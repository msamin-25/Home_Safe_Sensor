"""Scenario engine: time scaling, playlists, looping, idle heartbeats, commands."""

from __future__ import annotations

import asyncio
from typing import Any

import pytest
from sqlmodel import Session

from app.models import Device
from app.sim.engine import LOOP_GAP_S, SimEngine
from app.sim.scenarios import get_scenario, load_scenarios


def _device(session: Session, dads: Any) -> Device:
    return dads[1]


def test_scenarios_loaded_from_shared_vectors() -> None:
    sc = load_scenarios()
    assert len(sc) >= 15
    with pytest.raises(KeyError):
        get_scenario("missing")


def test_time_scaled_playback(session: Session, dads: Any) -> None:
    eng = SimEngine()
    eng.time_scale = 60
    vd = eng.register(_device(session, dads), mode="scenario", playlist=["05-oven-door-open"], loop=False)
    due = eng.next_samples(vd, 1.0)  # 1 real second = 60 sim seconds → t=0..60
    assert [s["t"] for s in due] == [0, 10, 20, 30, 40, 50, 60]
    n = len(get_scenario("05-oven-door-open")["samples"])
    rest = eng.next_samples(vd, 1000.0)
    assert len(due) + len(rest) == n
    assert vd.mode == "idle"  # non-looping playlist ends idle


def test_looping_playlist_with_gap_and_monotonic_time(session: Session, dads: Any) -> None:
    eng = SimEngine()
    eng.time_scale = 1
    vd = eng.register(
        _device(session, dads), mode="scenario", playlist=["05-oven-door-open", "08-induction-pan-removed"]
    )
    last = get_scenario("05-oven-door-open")["samples"][-1]["t"]
    first = eng.next_samples(vd, last + 1)
    assert first[-1]["t"] == last
    gap = eng.next_samples(vd, LOOP_GAP_S - 5)
    assert all(s["surface_c"] == 22.0 for s in gap)
    nxt = eng.next_samples(vd, 30)
    assert vd.scenario == "08-induction-pan-removed"
    ts = [s["t"] for s in first + gap + nxt]
    assert ts == sorted(ts) and len(set(ts)) == len(ts)


def test_idle_heartbeats_and_external_mode(session: Session, dads: Any) -> None:
    eng = SimEngine()
    vd = eng.register(_device(session, dads), mode="idle")
    eng.time_scale = 1
    assert [s["t"] for s in eng.next_samples(vd, 25)] == [0, 10, 20]
    vd.mode = "external"
    assert eng.next_samples(vd, 100) == []


def test_command_sink_and_process(session: Session, dads: Any) -> None:
    eng = SimEngine()
    dev = _device(session, dads)
    vd = eng.register(dev, mode="external")
    assert eng.command_sink(dev.serial, {"command": "acknowledge"}) is True
    assert eng.command_sink("nope", {"command": "acknowledge"}) is False
    assert (
        eng.command_sink(dev.serial, {"command": "identify"}) is True
    )  # accepted, not queued for the detector
    assert vd.pending_commands == ["acknowledge"]
    out = eng.process(vd, {"t": 0, "surface_c": 22.0, "ambient_c": 22.0, "presence": False})
    assert out["state"] == "IDLE" and vd.pending_commands == []
    assert any(e["type"] == "command_ignored" for e in out["events"])


def test_process_for_deleted_device_unregisters(session: Session, dads: Any) -> None:
    eng = SimEngine()
    dev = Device(serial="sim-gone", token_hash="x", household_id=dads[0].id, simulated=True)
    session.add(dev)
    session.commit()
    vd = eng.register(dev)
    dev.household_id = None
    session.add(dev)
    session.commit()
    eng.process(vd, {"t": 0, "surface_c": 22.0, "ambient_c": 22.0, "presence": False})
    assert eng.get(dev.id or 0) is None


def test_unknown_playlist_rejected(session: Session, dads: Any) -> None:
    with pytest.raises(KeyError):
        SimEngine().register(_device(session, dads), mode="scenario", playlist=["nope"])


async def test_run_loop_ticks_and_stops(session: Session, dads: Any) -> None:
    eng = SimEngine()
    eng.time_scale = 60
    eng.register(_device(session, dads), mode="scenario", playlist=["01-normal-cooking"])
    eng.start()
    await asyncio.sleep(0.6)
    await eng.stop()
    vd = next(iter(eng.devices.values()))
    assert vd.index > 0 and vd.seq > 0
