"""Simulator control. Everything here is SIMULATED and labelled as such.

* ``POST /api/sim/sessions``: anonymous sandbox household + virtual device
  for the public Kitchen Simulator (expires after 2 h).
* ``POST /api/sim/factory``: an unclaimed virtual device with a claim code,
  so the setup wizard works without hardware.
* Scenario playback (time-scaled, looping) and browser-driven samples.
"""

from __future__ import annotations

import secrets
from typing import Any

from fastapi import APIRouter, HTTPException, Request, status
from sqlmodel import select

from app.api.deps import PrincipalDep, SessionDep, household_access, limit, require_manager
from app.core.config import get_settings
from app.core.security import create_access_token, hash_secret, new_claim_code, new_device_token
from app.models import Device, Household, Member
from app.schemas import (
    DetectorOutput,
    FactoryDeviceOut,
    ScenarioOut,
    SimDeviceIn,
    SimDeviceOut,
    SimSampleIn,
    SimScenarioIn,
    SimSessionOut,
    SimTimeScaleIn,
)
from app.services.detection import VERSION as DETECTOR_VERSION
from app.sim.engine import VirtualDevice, engine
from app.sim.scenarios import get_scenario, load_scenarios

router = APIRouter(prefix="/api/sim", tags=["simulator"])


def _sim_out(vd: VirtualDevice) -> SimDeviceOut:
    return SimDeviceOut(
        device_id=vd.device_id,
        household_id=vd.household_id,
        mode=vd.mode,
        scenario=vd.scenario,
        loop=vd.loop,
        sim_t=int(vd.sim_t),
        state=vd.last_state,
    )


def new_virtual_device(session: SessionDep, household_id: int | None, name: str) -> tuple[Device, str]:
    code = new_claim_code()
    device = Device(
        serial=f"sim-{secrets.token_hex(4)}",
        household_id=household_id,
        name=name,
        token_hash=hash_secret(new_device_token()),
        claim_hash=None if household_id else hash_secret(code),
        simulated=True,
        firmware_version=f"sim-{DETECTOR_VERSION}",
    )
    session.add(device)
    session.commit()
    session.refresh(device)
    return device, code


@router.get("/scenarios", response_model=list[ScenarioOut])
def scenarios() -> list[ScenarioOut]:
    return [
        ScenarioOut(id=s["id"], title=s["title"], summary=s["summary"], stove=s["stove"])
        for s in load_scenarios().values()
    ]


@router.get("/scenarios/{scenario_id}")
def scenario(scenario_id: str) -> dict[str, Any]:
    try:
        return get_scenario(scenario_id)
    except KeyError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown scenario.") from exc


@router.post("/sessions", response_model=SimSessionOut, status_code=status.HTTP_201_CREATED)
def create_session(request: Request, session: SessionDep) -> SimSessionOut:
    limit(request, "simsession", 20)
    hh = Household(name="Simulator sandbox", parent_label="Dad", parent_name="Yusuf", sandbox=True)
    session.add(hh)
    session.commit()
    session.refresh(hh)
    assert hh.id is not None
    session.add(
        Member(
            household_id=hh.id,
            display_name="Amina",
            relationship="daughter",
            role="owner",
            email="amina@example.com",
            escalation_order=0,
        )
    )
    session.add(
        Member(
            household_id=hh.id, display_name="Omar", relationship="son", role="caregiver", escalation_order=1
        )
    )
    session.commit()
    device, _ = new_virtual_device(session, hh.id, "Kitchen (simulated)")
    engine.register(device, mode="external")
    assert device.id is not None
    ttl = get_settings().sim_session_ttl_minutes
    return SimSessionOut(
        token=create_access_token(None, household_id=hh.id, ttl_minutes=ttl),
        household_id=hh.id,
        device_id=device.id,
        expires_in_s=ttl * 60,
    )


@router.post("/factory", response_model=FactoryDeviceOut, status_code=status.HTTP_201_CREATED)
def factory_device(request: Request, session: SessionDep) -> FactoryDeviceOut:
    limit(request, "factory", 20)
    device, code = new_virtual_device(session, None, "Kitchen")
    return FactoryDeviceOut(
        serial=device.serial, claim_code=code, qr_payload=f"stillhot://claim?d={device.serial}&c={code}"
    )


@router.post("/devices", response_model=SimDeviceOut, status_code=status.HTTP_201_CREATED)
def create_sim_device(body: SimDeviceIn, session: SessionDep, principal: PrincipalDep) -> SimDeviceOut:
    _, member = household_access(session, principal, body.household_id)
    require_manager(member)
    device, _ = new_virtual_device(session, body.household_id, body.name)
    playlist = [s for s in (body.scenario or "").split(",") if s]
    try:
        vd = engine.register(
            device, mode="scenario" if playlist else "idle", playlist=playlist, loop=body.loop
        )
    except KeyError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown scenario.") from exc
    return _sim_out(vd)


def _vd(session: SessionDep, principal: PrincipalDep, device_id: int) -> VirtualDevice:
    device = session.get(Device, device_id)
    if device is None or device.household_id is None or not device.simulated:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Simulated device not found.")
    household_access(session, principal, device.household_id)
    vd = engine.get(device_id)
    if vd is None:
        vd = engine.register(device, mode="idle")
    return vd


@router.get("/devices/{device_id}", response_model=SimDeviceOut)
def get_sim_device(device_id: int, session: SessionDep, principal: PrincipalDep) -> SimDeviceOut:
    return _sim_out(_vd(session, principal, device_id))


@router.post("/devices/{device_id}/scenario", response_model=SimDeviceOut)
def run_scenario(
    device_id: int, body: SimScenarioIn, session: SessionDep, principal: PrincipalDep
) -> SimDeviceOut:
    vd = _vd(session, principal, device_id)
    playlist = [s for s in body.scenario.split(",") if s]
    try:
        for sid in playlist:
            get_scenario(sid)
    except KeyError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown scenario.") from exc
    with vd.lock:
        vd.restart(playlist=playlist, loop=body.loop, mode="scenario")
    return _sim_out(vd)


@router.post("/devices/{device_id}/samples", response_model=DetectorOutput)
def push_sample(
    device_id: int, body: SimSampleIn, request: Request, session: SessionDep, principal: PrincipalDep
) -> dict[str, Any]:
    limit(request, f"simsample:{device_id}", 1200)
    vd = _vd(session, principal, device_id)
    if vd.mode != "external":
        with vd.lock:
            vd.restart(playlist=[], mode="external")
    return engine.process(vd, body.model_dump(), session=session)


@router.post("/devices/{device_id}/reset", response_model=SimDeviceOut)
def reset_device(device_id: int, session: SessionDep, principal: PrincipalDep) -> SimDeviceOut:
    vd = _vd(session, principal, device_id)
    with vd.lock:
        vd.restart()
    return _sim_out(vd)


@router.get("/time-scale", response_model=SimTimeScaleIn)
def get_time_scale() -> SimTimeScaleIn:
    return SimTimeScaleIn(time_scale=engine.time_scale)


@router.put("/time-scale", response_model=SimTimeScaleIn)
def set_time_scale(body: SimTimeScaleIn, principal: PrincipalDep) -> SimTimeScaleIn:
    engine.time_scale = body.time_scale
    return body


@router.get("/households/{household_id}/devices", response_model=list[SimDeviceOut])
def list_sim_devices(household_id: int, session: SessionDep, principal: PrincipalDep) -> list[SimDeviceOut]:
    household_access(session, principal, household_id)
    ids = session.exec(select(Device.id).where(Device.household_id == household_id, Device.simulated)).all()
    return [_sim_out(vd) for i in ids if (vd := engine.get(i or 0)) is not None]
