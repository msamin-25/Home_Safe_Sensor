"""Devices: list, claim via QR code, rename/mounting, test alert, HTTPS ingest."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Header, HTTPException, Request, status
from sqlmodel import select

from app.api.deps import PrincipalDep, SessionDep, household_access, limit, require_manager
from app.core.config import get_settings
from app.core.security import hash_secret, normalize_claim_code
from app.models import Device, Household, Member, utcnow
from app.schemas import ClaimIn, DeviceOut, DevicePatch, IngestIn, IngestOut, TestAlertOut
from app.services import escalation, ingest
from app.services.commands import bus
from app.services.serialize import device_out
from app.services.timeline import add_event

router = APIRouter(tags=["devices"])


def _owned_device(session: SessionDep, principal: PrincipalDep, device_id: int) -> tuple[Device, Household]:
    device = session.get(Device, device_id)
    if device is None or device.household_id is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Device not found.")
    hh, _ = household_access(session, principal, device.household_id)
    return device, hh


@router.get("/api/households/{household_id}/devices", response_model=list[DeviceOut])
def list_devices(household_id: int, session: SessionDep, principal: PrincipalDep) -> list[dict[str, Any]]:
    household_access(session, principal, household_id)
    return [
        device_out(d) for d in session.exec(select(Device).where(Device.household_id == household_id)).all()
    ]


@router.get("/api/devices/{device_id}", response_model=DeviceOut)
def get_device(device_id: int, session: SessionDep, principal: PrincipalDep) -> dict[str, Any]:
    device, _ = _owned_device(session, principal, device_id)
    return device_out(device)


@router.patch("/api/devices/{device_id}", response_model=DeviceOut)
def update_device(
    device_id: int, body: DevicePatch, session: SessionDep, principal: PrincipalDep
) -> dict[str, Any]:
    device, hh = _owned_device(session, principal, device_id)
    _, member = household_access(session, principal, hh.id or 0)
    require_manager(member)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(device, k, v)
    session.add(device)
    session.commit()
    session.refresh(device)
    return device_out(device)


@router.post("/api/devices/claim", response_model=DeviceOut)
def claim_device(
    body: ClaimIn, request: Request, session: SessionDep, principal: PrincipalDep
) -> dict[str, Any]:
    limit(request, "claim", 20)
    hh, member = household_access(session, principal, body.household_id)
    require_manager(member)
    code_hash = hash_secret(normalize_claim_code(body.claim_code))
    device = session.exec(select(Device).where(Device.claim_hash == code_hash)).first()
    if device is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "We couldn't find a StillHot with that code. Check the sticker and try again.",
        )
    if device.household_id is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This StillHot is already set up in another household.")
    device.household_id = hh.id
    device.name = body.name
    device.claim_hash = None  # single use
    device.claimed_at = utcnow()
    session.add(device)
    session.commit()
    session.refresh(device)
    add_event(session, hh, "device_claimed", device=device, name=device.name)
    if device.simulated:
        from app.sim.engine import engine

        engine.register(device, mode="external" if hh.sandbox else "idle")
    return device_out(device)


@router.post("/api/devices/{device_id}/test-alert", response_model=TestAlertOut)
def test_alert(device_id: int, session: SessionDep, principal: PrincipalDep) -> TestAlertOut:
    device, hh = _owned_device(session, principal, device_id)
    created = escalation.enqueue(session, hh, "test", scope=f"d{device.id}:test:{int(utcnow().timestamp())}")
    escalation.process_due(session)
    add_event(session, hh, "test_alert", device=device)
    bus.send(device.serial, "test_alert")
    ids = sorted({d.member_id for d in created})
    names = [m.display_name for m in (session.get(Member, i) for i in ids) if m is not None]
    return TestAlertOut(queued=len(created), recipients=ids, recipient_names=names)


# --- device-facing HTTPS ingest (MQTT alternative) ---------------------------
def _device_from_token(session: SessionDep, authorization: str | None) -> Device:
    if not authorization or not authorization.startswith("Device "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "device token required")
    device = session.exec(
        select(Device).where(Device.token_hash == hash_secret(authorization[7:].strip()))
    ).first()
    if device is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "unknown device token")
    return device


@router.post("/api/ingest", response_model=IngestOut, tags=["device ingest"])
def ingest_http(
    body: IngestIn,
    request: Request,
    session: SessionDep,
    authorization: Annotated[str | None, Header()] = None,
) -> IngestOut:
    device = _device_from_token(session, authorization)
    limit(request, f"ingest:{device.serial}", 240)
    if device.household_id is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "device not claimed yet")
    ingest.touch_device(session, device)
    if body.status:
        ingest.apply_status(session, device, body.status)
    if body.telemetry:
        ingest.record_telemetry(session, device, body.telemetry.model_dump())
    accepted = ingest.apply_device_events(session, device, [e.model_dump() for e in body.events])
    return IngestOut(accepted_events=accepted, commands=bus.drain(device.serial))


@router.get("/api/push/vapid-public-key", tags=["devices"])
def vapid_public_key() -> dict[str, str | None]:
    return {"public_key": get_settings().vapid_public_key}
