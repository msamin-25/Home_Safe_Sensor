#!/usr/bin/env python3
"""Record the in-browser demo of the family app (for static hosting, e.g. Vercel).

The family app normally talks to the FastAPI backend. A static host has no backend, so the
production web build serves the family app from data recorded here. This script runs the
*real* backend in memory (the seed households, the shared detector, and the real ingest,
escalation and timeline code), plays a week of fictional cooking sessions through it with a
fake clock, and saves exactly what the API returns to the demo account.

    .venv/bin/python scripts/export_demo_data.py           # (re)write the JSON
    .venv/bin/python scripts/export_demo_data.py --check   # CI: fail if the committed JSON is stale

Everything is fictional and the output is deterministic (same code + vectors → same file).
The web app moves every timestamp so the recording's "now" becomes the visitor's "now", and
re-renders the clock time in each sentence (stored as "{at}").
"""

from __future__ import annotations

import argparse
import itertools
import json
import os
import subprocess
import sys
import types
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

REPO = Path(__file__).resolve().parents[1]
BACKEND = REPO / "backend"
OUT = REPO / "frontend" / "src" / "features" / "demo" / "demo-data.json"
MARK = "DEMO-JSON:"

TZ = ZoneInfo("America/Toronto")  # the seed households' timezone
TODAY = datetime(2026, 11, 26, tzinfo=TZ)  # a Thursday; only used inside the recording
WEEK_START = (TODAY - timedelta(days=7)).replace(hour=6)

# (days ago, local start, household index, scenario). Strictly chronological, ≥ 2 h apart.
# Scripted replies inside a scenario (e.g. "acknowledge" in 04) are sent by Amina through the API.
SCHEDULE: list[tuple[int, str, int, str]] = [
    (6, "08:00", 0, "01-normal-cooking"),
    (6, "12:00", 1, "02-simmer-while-present"),
    (6, "18:30", 2, "15-fast-heating-oil"),
    (5, "07:30", 1, "06-boiled-pot-removed"),
    (5, "17:30", 0, "01-normal-cooking"),
    (4, "12:00", 0, "07-stove-cooling-naturally"),
    (4, "18:00", 2, "14-two-burners"),
    (3, "08:30", 1, "02-simmer-while-present"),
    (3, "17:40", 0, "04-walked-away-and-left"),
    (2, "11:30", 2, "03-walked-away-back-4min"),
    (2, "17:00", 0, "09-pir-dropout"),
    (2, "22:30", 1, "12-overnight-warmer"),
    (1, "08:00", 0, "01-normal-cooking"),
    (1, "12:30", 1, "02-simmer-while-present"),
    (1, "19:00", 2, "15-fast-heating-oil"),
    (0, "08:15", 1, "06-boiled-pot-removed"),
    (0, "12:00", 2, "14-two-burners"),
]
# In progress when the visitor arrives: Dad walked away, the chime didn't bring him back,
# and Amina (first in line) has just been told. The recording stops 60 s after that.
ACTIVE: tuple[str, int, str] = ("17:20", 0, "04-walked-away-and-left")
ACK_KINDS = ("acknowledge", "calling", "false_alarm")
VARIANTS = ("base", *ACK_KINDS, "test_alert")


def local(days_ago: int, hhmm: str) -> datetime:
    h, m = (int(x) for x in hhmm.split(":"))
    return (TODAY - timedelta(days=days_ago)).replace(hour=h, minute=m).astimezone(UTC)


# ----------------------------------------------------------------------------- one variant
def run_variant(variant: str) -> dict[str, Any]:  # noqa: C901, PLR0915 - a linear recording script
    os.environ.update(
        STILLHOT_ENV="dev",
        STILLHOT_DATABASE_URL="sqlite://",
        STILLHOT_START_WORKERS="false",
        STILLHOT_SEED_DEMO="true",
        STILLHOT_SIM_AUTOSTART="false",
        STILLHOT_RATE_LIMIT_PER_MINUTE="1000000",
        STILLHOT_LOGIN_RATE_LIMIT_PER_MINUTE="1000",
    )
    os.chdir(BACKEND)
    sys.path.insert(0, str(BACKEND))
    import logging

    logging.disable(logging.CRITICAL)

    import app.models as models

    clock = [WEEK_START]

    class FakeDateTime(datetime):
        @classmethod
        def now(cls, tz: Any = None) -> datetime:  # type: ignore[override]
            return clock[0] if tz is None else clock[0].astimezone(tz)

    models.datetime = FakeDateTime  # type: ignore[misc]  # app.models.utcnow() reads this name

    import app.sim.engine as engine_mod

    ids = itertools.count(1)
    engine_mod.uuid = types.SimpleNamespace(uuid4=lambda: uuid.UUID(int=next(ids)))  # type: ignore[assignment]

    from fastapi.testclient import TestClient

    from app.db import session_scope
    from app.main import app
    from app.services import escalation
    from app.services import text as text_mod
    from app.services.detection import Detector
    from app.sim.engine import IDLE_SAMPLE, engine
    from app.sim.scenarios import get_scenario

    def base_t(at: datetime) -> int:
        return int((at - WEEK_START).total_seconds())

    with TestClient(app) as client:
        token = client.post("/api/auth/login", json={"email": "amina@example.com", "password": "stillhot-demo"})
        auth = {"Authorization": f"Bearer {token.json()['access_token']}"}

        def get(path: str, **params: Any) -> Any:
            r = client.get(path, headers=auth, params=params)
            assert r.status_code == 200, (path, r.status_code, r.text)
            return r.json()

        households = get("/api/households")
        hids = [h["id"] for h in households]
        devices = [get(f"/api/households/{hid}/devices")[0]["id"] for hid in hids]

        def reply(hidx: int, kind: str) -> None:
            for a in get(f"/api/households/{hids[hidx]}/alerts", status="active"):
                if a["status"] == "open":
                    client.post(f"/api/alerts/{a['id']}/acknowledge", json={"kind": kind}, headers=auth)

        def step(hidx: int, sample: dict[str, Any]) -> str:
            vd = engine.get(devices[hidx])
            assert vd is not None
            engine.process(vd, sample)
            with session_scope() as s:
                escalation.process_due(s, now=clock[0])
            return vd.last_state

        def start_session(hidx: int, scenario: str) -> None:
            vd = engine.get(devices[hidx])
            assert vd is not None
            # One continuous device (same boot_id, monotonic time): a fresh detector per session
            # with the scenario's config, but no "restart" as far as the backend can tell.
            vd.mode, vd.playlist, vd.item, vd.index = "scenario", [scenario], 0, 0
            vd.detector = Detector(dict(get_scenario(scenario)["config"]))

        def play(hidx: int, start: datetime, scenario: str, stop_when_told: bool = False) -> list[dict[str, Any]]:
            """Play a scenario. Returns the samples not yet played (when stopped early)."""
            start_session(hidx, scenario)
            samples = list(get_scenario(scenario)["samples"])
            stop_at: int | None = None
            for i, s in enumerate(samples):
                clock[0] = start + timedelta(seconds=int(s["t"]))
                if s.get("command"):
                    reply(hidx, str(s["command"]))  # Amina replies in the app; the bus tells the device
                sample = {k: v for k, v in s.items() if k not in ("t", "command")}
                sample["t"] = base_t(start) + int(s["t"])
                step(hidx, sample)
                if stop_when_told and stop_at is None:
                    active = get(f"/api/households/{hids[hidx]}/alerts", status="active")
                    if any(a["highest_step"] in ("primary", "all") for a in active):
                        stop_at = int(s["t"]) + 60
                if stop_at is not None and int(s["t"]) >= stop_at:
                    return samples[i + 1 :]
            # Let the stove cool to idle before the next session (as a real, always-on device would).
            end = start + timedelta(seconds=int(samples[-1]["t"]))
            idle_streak = 0
            for k in range(1, 541):
                clock[0] = end + timedelta(seconds=10 * k)
                state = step(hidx, {"t": base_t(clock[0]), **IDLE_SAMPLE})
                idle_streak = idle_streak + 1 if state == "IDLE" else 0
                if idle_streak >= 3:
                    break
            return []

        for days_ago, hhmm, hidx, scenario in SCHEDULE:
            play(hidx, local(days_ago, hhmm), scenario)
        hhmm, active_hidx, scenario = ACTIVE
        rest = play(active_hidx, local(0, hhmm), scenario, stop_when_told=True)
        now = clock[0]
        for hidx in range(len(hids)):  # a heartbeat from the other devices, so they're "seen just now"
            if hidx != active_hidx:
                step(hidx, {"t": base_t(now), **IDLE_SAMPLE})

        def snapshot(only: list[int] | None = None) -> dict[str, Any]:
            per: dict[str, Any] = {}
            for hid in only or hids:
                per[str(hid)] = {
                    "household": get(f"/api/households/{hid}"),
                    "devices": get(f"/api/households/{hid}/devices"),
                    "events": get(f"/api/households/{hid}/events", limit=200),
                    "alerts_active": get(f"/api/households/{hid}/alerts", status="active"),
                    "members": get(f"/api/households/{hid}/members"),
                    "summary": get(f"/api/households/{hid}/summary/weekly"),
                    "consent": get(f"/api/households/{hid}/consent"),
                }
            return {"households": get("/api/households"), "per_household": per}

        result: dict[str, Any] = {"exported_at": now.isoformat().replace("+00:00", "Z")}
        if variant == "base":
            result["snapshot"] = snapshot()
            real_clock = text_mod.clock
            text_mod.clock = lambda ts, tz: "{at}"  # type: ignore[assignment]
            result["templates"] = {
                str(h["id"]): {
                    kind: text_mod.timeline_text(kind, h["parent_label"], now, h["timezone"])
                    for kind in ("test_alert", "consent_recorded")
                }
                for h in households
            }
            text_mod.clock = real_clock  # type: ignore[assignment]
        elif variant in ACK_KINDS:
            active = get(f"/api/households/{hids[active_hidx]}/alerts", status="active")
            alert_id = next(a["id"] for a in active if a["status"] == "open")
            r = client.post(f"/api/alerts/{alert_id}/acknowledge", json={"kind": variant}, headers=auth)
            assert r.status_code == 200, r.text
            # The device hears the reply on its next reading (10 s later) and changes state.
            nxt = rest[0]
            clock[0] = now + timedelta(seconds=10)
            sample = {k: v for k, v in nxt.items() if k not in ("t", "command")}
            sample["t"] = base_t(now) + 10
            step(active_hidx, sample)
            result["alert_id"] = alert_id
            result["snapshot"] = snapshot(only=[hids[active_hidx]])
        elif variant == "test_alert":
            out: dict[str, Any] = {}
            for dev in devices:
                r = client.post(f"/api/devices/{dev}/test-alert", headers=auth)
                assert r.status_code == 200, r.text
                out[str(dev)] = r.json()
            result["test_alert"] = out
        return result


# ----------------------------------------------------------------------------- assembly
def templatize(snapshot: dict[str, Any]) -> None:
    """Replace each event's clock time ("5:12 pm") with "{at}" so the browser can re-render it."""
    sys.path.insert(0, str(BACKEND))
    from app.services.text import clock

    for per in snapshot["per_household"].values():
        tz = per["household"]["timezone"]
        for ev in per["events"]:
            at = clock(datetime.fromisoformat(ev["ts"].replace("Z", "+00:00")), tz)
            if at in ev["text"]:
                ev["text"] = ev["text"].replace(at, "{at}", 1)


def build() -> str:
    env = {**os.environ, "PYTHONHASHSEED": "0", "PYTHONWARNINGS": "ignore"}
    procs = {
        v: subprocess.Popen(  # noqa: S603 - runs this same script
            [sys.executable, __file__, "--variant", v], stdout=subprocess.PIPE, text=True, env=env
        )
        for v in VARIANTS
    }
    results: dict[str, dict[str, Any]] = {}
    for v, p in procs.items():
        stdout, _ = p.communicate()
        if p.returncode != 0:
            raise SystemExit(f"variant {v} failed (exit {p.returncode})")
        line = next(ln for ln in stdout.splitlines() if ln.startswith(MARK))
        results[v] = json.loads(line[len(MARK) :])

    base = results["base"]
    exported = {r["exported_at"] for r in results.values()}
    assert len(exported) == 1, f"variants disagree on 'now': {exported}"
    templatize(base["snapshot"])
    after: dict[str, Any] = {}
    for kind in ACK_KINDS:
        templatize(results[kind]["snapshot"])
        after[kind] = {"alert_id": results[kind]["alert_id"], **results[kind]["snapshot"]}
    doc = {
        "about": (
            "Recorded from the real StillHot backend by scripts/export_demo_data.py. Fictional people and "
            "readings. Used only by the static web build, which has no backend. Do not edit by hand."
        ),
        "exported_at": base["exported_at"],
        "demo_login": {"email": "amina@example.com"},
        "snapshot": base["snapshot"],
        "templates": base["templates"],
        "after_ack": after,
        "test_alert_expected": results["test_alert"]["test_alert"],
    }
    return json.dumps(doc, indent=1, ensure_ascii=False) + "\n"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true", help="fail if the committed JSON is out of date")
    ap.add_argument("--variant", choices=VARIANTS, help=argparse.SUPPRESS)
    args = ap.parse_args()
    if args.variant:
        print(MARK + json.dumps(run_variant(args.variant)), flush=True)
        return
    text = build()
    if args.check:
        if not OUT.exists() or OUT.read_text() != text:
            raise SystemExit(f"{OUT.relative_to(REPO)} is out of date: run `make demo-data` and commit it.")
        print(f"{OUT.relative_to(REPO)} is up to date.")
        return
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text)
    print(f"wrote {OUT.relative_to(REPO)} ({len(text) // 1024} KB)")


if __name__ == "__main__":
    main()
