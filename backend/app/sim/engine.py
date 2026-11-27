"""Virtual devices + time-scaled scenario engine. SIMULATED, labelled as such.

A virtual device is "firmware in the cloud": it runs the shared detector
(the same file the ESP32 runs) and pushes its output through exactly the same
ingest path a real device uses. Three modes:

* ``scenario`` — replays golden-vector traces at ``time_scale`` (1 to 60 times real time),
  optionally looping through a playlist (``make sim``).
* ``external`` — the browser's kitchen model is the sensor; it POSTs samples
  and gets the detector output back (Kitchen Simulator in backend mode,
  ADR 0006).
* ``idle`` — cold stove heartbeats, so the device stays "online".
"""

from __future__ import annotations

import asyncio
import contextlib
import threading
import time
import uuid
from dataclasses import dataclass, field
from typing import Any

from sqlmodel import Session

from app.core.config import get_settings
from app.core.logging import get_logger
from app.db import session_scope
from app.models import Device
from app.services import ingest
from app.services.detection import Detector
from app.sim.scenarios import get_scenario

log = get_logger("sim")

IDLE_SAMPLE = {"surface_c": 22.0, "ambient_c": 22.0, "presence": False}
LOOP_GAP_S = 120  # sim-seconds of idle between playlist items


@dataclass
class VirtualDevice:
    device_id: int
    serial: str
    household_id: int
    mode: str = "idle"
    playlist: list[str] = field(default_factory=list)
    loop: bool = True
    detector: Detector = field(default_factory=Detector)
    boot_id: str = field(default_factory=lambda: uuid.uuid4().hex[:12])
    seq: int = 0
    sim_t: float = 0.0
    next_sample_t: int = 0
    item: int = 0
    index: int = 0
    gap_until: float | None = None
    last_state: str = "IDLE"
    pending_commands: list[str] = field(default_factory=list)
    lock: threading.Lock = field(default_factory=threading.Lock)
    t_offset: int = 0  # keeps device time monotonic across playlist items

    @property
    def scenario(self) -> str | None:
        return self.playlist[self.item] if self.playlist else None

    def restart(
        self, playlist: list[str] | None = None, loop: bool | None = None, mode: str | None = None
    ) -> None:
        if playlist is not None:
            self.playlist = playlist
        if loop is not None:
            self.loop = loop
        if mode is not None:
            self.mode = mode
        self.detector = Detector(self._config())
        self.boot_id = uuid.uuid4().hex[:12]
        self.seq = 0
        self.sim_t = 0.0
        self.next_sample_t = 0
        self.item = 0
        self.index = 0
        self.gap_until = None
        self.t_offset = 0

    def _config(self) -> dict[str, Any]:
        if self.mode == "scenario" and self.scenario:
            return dict(get_scenario(self.scenario)["config"])
        return {}


class SimEngine:
    def __init__(self) -> None:
        self.devices: dict[int, VirtualDevice] = {}
        self.time_scale: float = get_settings().sim_default_time_scale
        self._task: asyncio.Task[None] | None = None
        self._lock = threading.Lock()

    # ------------------------------------------------------------- registry
    def register(
        self, device: Device, mode: str = "idle", playlist: list[str] | None = None, loop: bool = True
    ) -> VirtualDevice:
        assert device.id is not None and device.household_id is not None
        for sid in playlist or []:
            get_scenario(sid)  # raises KeyError for unknown scenarios
        vd = VirtualDevice(device_id=device.id, serial=device.serial, household_id=device.household_id)
        vd.restart(playlist=playlist or [], loop=loop, mode=mode)
        with self._lock:
            self.devices[device.id] = vd
        return vd

    def unregister(self, device_id: int) -> None:
        with self._lock:
            self.devices.pop(device_id, None)

    def get(self, device_id: int) -> VirtualDevice | None:
        return self.devices.get(device_id)

    def command_sink(self, serial: str, msg: dict[str, Any]) -> bool:
        for vd in list(self.devices.values()):
            if vd.serial == serial:
                if msg["command"] in ("acknowledge", "calling", "false_alarm"):
                    with vd.lock:
                        vd.pending_commands.append(str(msg["command"]))
                return True
        return False

    # ------------------------------------------------------------ stepping
    def process(
        self, vd: VirtualDevice, sample: dict[str, Any], session: Session | None = None
    ) -> dict[str, Any]:
        """Step the detector with one sample and ingest the output. Thread-safe per device."""
        with vd.lock:
            sample = dict(sample)
            if sample.get("command") is None and vd.pending_commands:
                sample["command"] = vd.pending_commands.pop(0)
            out = vd.detector.step(sample)
            events = self._to_device_events(vd, out)
            vd.last_state = str(out["state"])
        if session is not None:
            self._ingest(session, vd, sample, out, events)
        else:
            with session_scope() as s:
                self._ingest(s, vd, sample, out, events)
        return out

    def _to_device_events(self, vd: VirtualDevice, out: dict[str, Any]) -> list[dict[str, Any]]:
        evs: list[dict[str, Any]] = []
        for e in out["events"]:
            vd.seq += 1
            data = {k: v for k, v in e.items() if k not in ("t", "type")}
            evs.append(
                {
                    "boot_id": vd.boot_id,
                    "seq": vd.seq,
                    "t": out["t"],
                    "kind": "event",
                    "type": e["type"],
                    "state": out["state"],
                    "data": data,
                }
            )
        for a in out["actions"]:
            vd.seq += 1
            data = {k: v for k, v in a.items() if k not in ("t", "type", "queued")}
            if a["type"].startswith("notify_"):
                data["absent_s"] = out["absent_s"]
            evs.append(
                {
                    "boot_id": vd.boot_id,
                    "seq": vd.seq,
                    "t": out["t"],
                    "kind": "action",
                    "type": a["type"],
                    "state": out["state"],
                    "queued": bool(a.get("queued")),
                    "data": data,
                }
            )
        return evs

    def _ingest(
        self,
        session: Session,
        vd: VirtualDevice,
        sample: dict[str, Any],
        out: dict[str, Any],
        events: list[dict[str, Any]],
    ) -> None:
        device = session.get(Device, vd.device_id)
        if device is None or device.household_id is None:
            self.unregister(vd.device_id)
            return
        ingest.touch_device(session, device)
        extra = {
            "next_step": out["next_step"],
            "hot": out["hot"],
            "cooling": out["cooling"],
            "slope": out["slope"],
            "inner": out["inner"],
            "actions": out["actions"],
            "detector_events": out["events"],
            "mode": vd.mode,
            "scenario": vd.scenario,
        }
        ingest.record_telemetry(
            session,
            device,
            {
                "t": out["t"],
                "surface_c": sample.get("surface_c"),
                "ambient_c": sample.get("ambient_c"),
                "presence": sample.get("presence", False),
                "state": out["state"],
                "absent_s": out["absent_s"],
            },
            extra=extra,
        )
        if events:
            ingest.apply_device_events(session, device, events)

    def next_samples(self, vd: VirtualDevice, real_dt: float) -> list[dict[str, Any]]:
        """Advance ``vd``'s sim clock and return the samples now due."""
        vd.sim_t += real_dt * self.time_scale
        due: list[dict[str, Any]] = []
        if vd.mode == "idle" or (vd.mode == "scenario" and not vd.playlist):
            while vd.next_sample_t <= vd.sim_t:
                due.append({"t": vd.next_sample_t, **IDLE_SAMPLE})
                vd.next_sample_t += 10
            return due
        if vd.mode != "scenario":
            return due
        while True:
            if vd.gap_until is not None:
                if vd.sim_t < vd.gap_until:
                    while vd.next_sample_t <= vd.sim_t:
                        due.append({"t": vd.next_sample_t, **IDLE_SAMPLE})
                        vd.next_sample_t += 10
                    return due
                vd.gap_until = None
                vd.item = (vd.item + 1) % len(vd.playlist)
                vd.index = 0
                vd.t_offset = vd.next_sample_t
            assert vd.scenario is not None
            samples = get_scenario(vd.scenario)["samples"]
            if vd.index >= len(samples):
                if not vd.loop and vd.item == len(vd.playlist) - 1:
                    vd.mode = "idle"
                    return due
                vd.gap_until = vd.sim_t + LOOP_GAP_S
                continue
            nxt = samples[vd.index]
            t = vd.t_offset + int(nxt["t"])
            if t > vd.sim_t:
                return due
            s = {k: v for k, v in nxt.items() if k != "t"}
            s["t"] = t
            due.append(s)
            vd.index += 1
            vd.next_sample_t = t + 10

    async def run(self, interval: float = 0.25) -> None:
        last = time.monotonic()
        while True:
            await asyncio.sleep(interval)
            now = time.monotonic()
            dt, last = now - last, now
            for vd in list(self.devices.values()):
                if vd.mode == "external":
                    continue
                with vd.lock:
                    due = self.next_samples(vd, dt)
                for sample in due:
                    try:
                        await asyncio.to_thread(self.process, vd, sample)
                    except Exception:
                        log.exception("sim device %s failed", vd.device_id)

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._task = asyncio.get_running_loop().create_task(self.run())

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task
            self._task = None


engine = SimEngine()
