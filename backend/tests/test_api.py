"""HTTP + WebSocket API tests (household-scoped authorization everywhere)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select
from starlette.websockets import WebSocketDisconnect

from app.core.security import hash_secret
from app.models import Alert, Device, Household, User
from app.sim.engine import engine as sim_engine

VECTOR = Path(__file__).resolve().parents[2] / "shared" / "vectors" / "04-walked-away-and-left.json"


def _hh_id(client: TestClient, auth: dict[str, str], name: str = "Dad's place") -> int:
    return next(h["id"] for h in client.get("/api/households", headers=auth).json() if h["name"] == name)


# ----------------------------------------------------------------------- auth
def test_login_and_me(client: TestClient, auth: dict[str, str]) -> None:
    assert client.get("/api/auth/me", headers=auth).json()["email"] == "amina@example.com"
    assert (
        client.post("/api/auth/login", json={"email": "amina@example.com", "password": "nope"}).status_code
        == 401
    )
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401


def test_login_rate_limited(client: TestClient) -> None:
    codes = [
        client.post("/api/auth/login", json={"email": "x@example.com", "password": "x"}).status_code
        for _ in range(12)
    ]
    assert codes[-1] == 429


def test_meta_endpoints(client: TestClient) -> None:
    h = client.get("/healthz").json()
    assert h["ok"] and h["notifiers"]["sms"].startswith("stub")
    p = client.get("/api/privacy").json()
    assert any("no camera" in x for x in p["points"]) and "not a certified safety device" in p["disclaimer"]
    assert client.get("/api/push/vapid-public-key").json() == {"public_key": None}
    assert "/api/households" in client.get("/openapi.json").json()["paths"]


# ----------------------------------------------------------------- households
def test_households_are_scoped_to_membership(
    client: TestClient, auth: dict[str, str], session: Session
) -> None:
    hhs = client.get("/api/households", headers=auth).json()
    assert {h["name"] for h in hhs} == {"Dad's place", "Aunt Grace's apartment", "Daniel's condo"}
    stranger = Household(name="Someone else's")
    session.add(stranger)
    session.commit()
    for path in ("", "/members", "/devices", "/events", "/alerts", "/summary/weekly", "/consent"):
        assert client.get(f"/api/households/{stranger.id}{path}", headers=auth).status_code == 404
    assert client.get("/api/households/99999", headers=auth).status_code == 404


def test_create_and_patch_household(client: TestClient, auth: dict[str, str]) -> None:
    r = client.post("/api/households", json={"name": "Mom's", "parent_label": "Mom"}, headers=auth)
    assert r.status_code == 201
    hid = r.json()["id"]
    r = client.patch(f"/api/households/{hid}", json={"plan": "alert_plan"}, headers=auth)
    assert r.json()["plan"] == "alert_plan"
    members = client.get(f"/api/households/{hid}/members", headers=auth).json()
    assert members[0]["role"] == "owner"


def test_members_crud_reorder_and_roles(client: TestClient, auth: dict[str, str]) -> None:
    hid = _hh_id(client, auth)
    r = client.post(
        f"/api/households/{hid}/members",
        json={
            "display_name": "Sam",
            "email": "sam@example.com",
            "quiet_start": "22:00",
            "quiet_end": "07:00",
        },
        headers=auth,
    )
    assert r.status_code == 201
    sam = r.json()
    assert (
        client.post(
            f"/api/households/{hid}/members",
            json={"display_name": "Bad", "quiet_start": "25:00"},
            headers=auth,
        ).status_code
        == 422
    )
    r = client.patch(
        f"/api/households/{hid}/members/{sam['id']}", json={"receives_alerts": False}, headers=auth
    )
    assert r.json()["receives_alerts"] is False
    ids = [m["id"] for m in client.get(f"/api/households/{hid}/members", headers=auth).json()]
    reordered = client.put(
        f"/api/households/{hid}/members/order", json={"member_ids": list(reversed(ids))}, headers=auth
    )
    assert [m["id"] for m in reordered.json()] == list(reversed(ids))
    assert (
        client.put(
            f"/api/households/{hid}/members/order", json={"member_ids": [99999]}, headers=auth
        ).status_code
        == 400
    )
    assert client.delete(f"/api/households/{hid}/members/{sam['id']}", headers=auth).status_code == 204
    owner = next(
        m for m in client.get(f"/api/households/{hid}/members", headers=auth).json() if m["role"] == "owner"
    )
    assert client.delete(f"/api/households/{hid}/members/{owner['id']}", headers=auth).status_code == 409
    assert client.patch(f"/api/households/{hid}/members/99999", json={}, headers=auth).status_code == 404
    sub = {"member_id": owner["id"], "endpoint": "https://push.example/abc", "p256dh": "k", "auth": "a"}
    assert client.post(f"/api/households/{hid}/push-subscriptions", json=sub, headers=auth).status_code == 201
    assert client.post(f"/api/households/{hid}/push-subscriptions", json=sub, headers=auth).status_code == 201


def test_viewer_cannot_manage(client: TestClient, auth: dict[str, str]) -> None:
    hid = _hh_id(client, auth, "Daniel's condo")  # Amina is a viewer here
    assert (
        client.post(f"/api/households/{hid}/members", json={"display_name": "X"}, headers=auth).status_code
        == 403
    )
    assert client.patch(f"/api/households/{hid}", json={"name": "Mine now"}, headers=auth).status_code == 403


def test_consent_and_weekly_summary(client: TestClient, auth: dict[str, str]) -> None:
    hid = _hh_id(client, auth)
    assert client.get(f"/api/households/{hid}/consent", headers=auth).json()["method"] == "in_person"
    body = {"parent_name": "Yusuf", "method": "video", "confirm_explained": True}
    assert client.post(f"/api/households/{hid}/consent", json=body, headers=auth).json()["method"] == "video"
    assert (
        client.post(
            f"/api/households/{hid}/consent", json={**body, "confirm_explained": False}, headers=auth
        ).status_code
        == 422
    )
    s = client.get(f"/api/households/{hid}/summary/weekly", headers=auth).json()
    assert "kitchen" in s["headline"]


# -------------------------------------------------------------------- devices
def test_factory_claim_flow(client: TestClient, auth: dict[str, str]) -> None:
    hid = _hh_id(client, auth)
    fac = client.post("/api/sim/factory").json()
    assert fac["simulated"] and fac["qr_payload"].startswith("stillhot://claim?d=sim-")
    r = client.post(
        "/api/devices/claim",
        json={
            "claim_code": fac["claim_code"].lower().replace("-", ""),
            "household_id": hid,
            "name": "Dad's kitchen",
        },
        headers=auth,
    )
    assert r.status_code == 200, r.text
    dev = r.json()
    assert dev["name"] == "Dad's kitchen" and dev["simulated"]
    again = client.post(
        "/api/devices/claim", json={"claim_code": fac["claim_code"], "household_id": hid}, headers=auth
    )
    assert again.status_code == 404  # claim codes are single-use
    assert (
        client.post(
            "/api/devices/claim", json={"claim_code": "ZZZZ-ZZZZ", "household_id": hid}, headers=auth
        ).status_code
        == 404
    )
    r = client.patch(
        f"/api/devices/{dev['id']}", json={"mount_height_cm": 70, "mount_angle_deg": 12}, headers=auth
    )
    assert r.json()["mount_height_cm"] == 70
    assert (
        client.patch(f"/api/devices/{dev['id']}", json={"mount_height_cm": 500}, headers=auth).status_code
        == 422
    )
    assert client.get(f"/api/devices/{dev['id']}", headers=auth).json()["status"] in ("idle", "offline")
    assert sim_engine.get(dev["id"]) is not None


def test_claim_conflict_when_already_claimed(
    client: TestClient, auth: dict[str, str], session: Session
) -> None:
    hid = _hh_id(client, auth)
    other = Household(name="Other")
    session.add(other)
    session.commit()
    session.add(
        Device(serial="taken-1", household_id=other.id, token_hash="t", claim_hash=hash_secret("ABCD-EFGH"))
    )
    session.commit()
    r = client.post("/api/devices/claim", json={"claim_code": "ABCD-EFGH", "household_id": hid}, headers=auth)
    assert r.status_code == 409


def test_test_alert_reaches_everyone(client: TestClient, auth: dict[str, str]) -> None:
    hid = _hh_id(client, auth)
    dev = client.get(f"/api/households/{hid}/devices", headers=auth).json()[0]
    r = client.post(f"/api/devices/{dev['id']}/test-alert", headers=auth).json()
    assert r["queued"] >= 3 and len(r["recipients"]) == 3
    deliveries = client.get(f"/api/households/{hid}/deliveries", headers=auth).json()
    assert all(d["step"] == "test" for d in deliveries) and any(d["status"] == "sent" for d in deliveries)
    assert client.get("/api/devices/99999", headers=auth).status_code == 404


def test_http_ingest_with_device_token(client: TestClient, session: Session) -> None:
    from app.core.security import new_device_token

    token = new_device_token()
    hh = session.exec(select(Household).where(Household.name == "Dad's place")).one()
    dev = Device(
        serial="real-0001", household_id=hh.id, token_hash=hash_secret(token), firmware_version="1.0.0"
    )
    session.add(dev)
    session.commit()
    body: dict[str, Any] = {
        "telemetry": {
            "seq": 1,
            "t": 10,
            "surface_c": 120.0,
            "ambient_c": 22.0,
            "presence": False,
            "state": "LOCAL_ALERT",
            "absent_s": 300,
        },
        "events": [
            {
                "boot_id": "b",
                "seq": 1,
                "t": 10,
                "kind": "action",
                "type": "local_alert_start",
                "state": "LOCAL_ALERT",
            }
        ],
        "status": {"online": True, "battery_pct": 90},
    }
    r = client.post("/api/ingest", json=body, headers={"Authorization": f"Device {token}"})
    assert r.status_code == 200 and r.json()["accepted_events"] == 1
    assert (
        client.post("/api/ingest", json=body, headers={"Authorization": f"Device {token}"}).json()[
            "accepted_events"
        ]
        == 0
    )
    assert client.post("/api/ingest", json=body, headers={"Authorization": "Device nope"}).status_code == 401
    assert client.post("/api/ingest", json=body).status_code == 401
    unclaimed_token = new_device_token()
    session.add(Device(serial="real-0002", token_hash=hash_secret(unclaimed_token)))
    session.commit()
    assert (
        client.post(
            "/api/ingest", json=body, headers={"Authorization": f"Device {unclaimed_token}"}
        ).status_code
        == 409
    )


# ----------------------------------------------------------- alerts end to end
def _play_vector(
    client: TestClient, headers: dict[str, str], device_id: int, until: int, ack: bool = False
) -> list[str]:
    v = json.loads(VECTOR.read_text())
    states: list[str] = []
    for s in v["samples"]:
        if s["t"] > until:
            break
        body = {k: s[k] for k in ("t", "surface_c", "ambient_c", "presence")}
        if ack and "command" in s:
            body["command"] = s["command"]
        out = client.post(f"/api/sim/devices/{device_id}/samples", json=body, headers=headers).json()
        if not states or states[-1] != out["state"]:
            states.append(out["state"])
    return states


def test_sandbox_session_walked_away_and_left(client: TestClient) -> None:
    s = client.post("/api/sim/sessions").json()
    h = {"Authorization": f"Bearer {s['token']}"}
    states = _play_vector(client, h, s["device_id"], until=1010)
    assert states[-1] == "FAMILY_ALERT"
    alerts = client.get(f"/api/households/{s['household_id']}/alerts?status=active", headers=h).json()
    assert len(alerts) == 1 and alerts[0]["headline"].startswith("Dad's stove is still hot")
    aid = alerts[0]["id"]
    assert client.get(f"/api/alerts/{aid}", headers=h).json()["highest_step"] == "all"
    r = client.post(f"/api/alerts/{aid}/acknowledge", json={"kind": "calling"}, headers=h)
    assert r.json()["status"] == "acknowledged" and r.json()["ack_kind"] == "calling"
    # The virtual device receives the command and pauses its own ladder.
    out = client.post(
        f"/api/sim/devices/{s['device_id']}/samples",
        json={"t": 1020, "surface_c": 110.0, "ambient_c": 22.0, "presence": False},
        headers=h,
    ).json()
    assert out["state"] == "ACKNOWLEDGED"
    # Sandbox tokens are bound to their household.
    other = client.post("/api/sim/sessions").json()
    assert (
        client.get(f"/api/alerts/{aid}", headers={"Authorization": f"Bearer {other['token']}"}).status_code
        == 404
    )
    assert client.get("/api/auth/me", headers=h).status_code == 404
    assert client.get("/api/households", headers=h).json()[0]["sandbox"] is True
    # Resolve by presence, then acknowledging again is a polite 409.
    for t in (1030, 1040):
        client.post(
            f"/api/sim/devices/{s['device_id']}/samples",
            json={"t": t, "surface_c": 110.0, "ambient_c": 22.0, "presence": True},
            headers=h,
        )
    assert client.get(f"/api/alerts/{aid}", headers=h).json()["status"] == "resolved"
    r = client.post(f"/api/alerts/{aid}/acknowledge", json={"kind": "acknowledge"}, headers=h)
    assert r.status_code == 409 and "No action needed" in r.json()["detail"]
    kinds = [
        e["kind"]
        for e in client.get(f"/api/households/{s['household_id']}/events?limit=50", headers=h).json()
    ]
    assert "alert_resolved" in kinds and "alert_acknowledged" in kinds
    page = client.get(f"/api/households/{s['household_id']}/events?limit=2", headers=h).json()
    older = client.get(
        f"/api/households/{s['household_id']}/events?before_id={page[-1]['id']}", headers=h
    ).json()
    assert all(e["id"] < page[-1]["id"] for e in older)
    resolved = client.get(f"/api/households/{s['household_id']}/alerts?status=resolved", headers=h).json()
    assert len(resolved) == 1


def test_false_alarm_feedback_endpoint(client: TestClient, session: Session) -> None:
    s = client.post("/api/sim/sessions").json()
    h = {"Authorization": f"Bearer {s['token']}"}
    _play_vector(client, h, s["device_id"], until=900)
    aid = client.get(f"/api/households/{s['household_id']}/alerts", headers=h).json()[0]["id"]
    r = client.post(
        f"/api/alerts/{aid}/feedback", json={"label": "false_alarm", "note": "slow cooking"}, headers=h
    )
    assert r.status_code == 200 and r.json()["label"] == "false_alarm"
    alert = session.get(Alert, aid)
    session.refresh(alert)
    assert alert is not None and alert.ack_kind == "false_alarm"
    deliveries = client.get(
        f"/api/households/{s['household_id']}/deliveries?alert_id={aid}", headers=h
    ).json()
    assert deliveries
    assert client.get("/api/alerts/99999", headers=h).status_code == 404


def test_acknowledge_as_chosen_member_in_sandbox(client: TestClient) -> None:
    s = client.post("/api/sim/sessions").json()
    h = {"Authorization": f"Bearer {s['token']}"}
    _play_vector(client, h, s["device_id"], until=900)
    members = client.get(f"/api/households/{s['household_id']}/members", headers=h).json()
    omar = next(m for m in members if m["display_name"] == "Omar")
    aid = client.get(f"/api/households/{s['household_id']}/alerts", headers=h).json()[0]["id"]
    r = client.post(
        f"/api/alerts/{aid}/acknowledge", json={"kind": "acknowledge", "member_id": omar["id"]}, headers=h
    )
    assert r.json()["acknowledged_by_member_id"] == omar["id"]


# ------------------------------------------------------------------ simulator
def test_sim_endpoints(client: TestClient, auth: dict[str, str]) -> None:
    sc = client.get("/api/sim/scenarios").json()
    assert len(sc) >= 15 and sc[0]["id"].startswith("01-")
    assert client.get("/api/sim/scenarios/04-walked-away-and-left").json()["expect"]["states"][0] == [
        0,
        "IDLE",
    ]
    assert client.get("/api/sim/scenarios/nope").status_code == 404
    hid = _hh_id(client, auth)
    r = client.post(
        "/api/sim/devices",
        json={"household_id": hid, "scenario": "01-normal-cooking,04-walked-away-and-left"},
        headers=auth,
    )
    assert r.status_code == 201 and r.json()["mode"] == "scenario"
    did = r.json()["device_id"]
    assert (
        client.post(
            "/api/sim/devices", json={"household_id": hid, "scenario": "bogus"}, headers=auth
        ).status_code
        == 404
    )
    assert client.get(f"/api/sim/devices/{did}", headers=auth).json()["scenario"] == "01-normal-cooking"
    r = client.post(
        f"/api/sim/devices/{did}/scenario", json={"scenario": "13-pet-passing", "loop": False}, headers=auth
    )
    assert r.json()["scenario"] == "13-pet-passing" and r.json()["loop"] is False
    assert (
        client.post(f"/api/sim/devices/{did}/scenario", json={"scenario": "zzz"}, headers=auth).status_code
        == 404
    )
    assert client.post(f"/api/sim/devices/{did}/reset", headers=auth).json()["sim_t"] == 0
    assert client.put("/api/sim/time-scale", json={"time_scale": 60}, headers=auth).json()["time_scale"] == 60
    assert client.get("/api/sim/time-scale").json()["time_scale"] == 60
    assert client.put("/api/sim/time-scale", json={"time_scale": 500}, headers=auth).status_code == 422
    listed = client.get(f"/api/sim/households/{hid}/devices", headers=auth).json()
    assert any(d["device_id"] == did for d in listed)
    real = client.get(f"/api/households/{hid}/devices", headers=auth).json()[0]["id"]
    sim_engine.unregister(real)
    assert (
        client.get(f"/api/sim/devices/{real}", headers=auth).json()["mode"] == "idle"
    )  # re-registered lazily
    assert client.get("/api/sim/devices/99999", headers=auth).status_code == 404


def test_sample_push_switches_scenario_device_to_external(client: TestClient, auth: dict[str, str]) -> None:
    hid = _hh_id(client, auth)
    did = client.post(
        "/api/sim/devices", json={"household_id": hid, "scenario": "01-normal-cooking"}, headers=auth
    ).json()["device_id"]
    out = client.post(
        f"/api/sim/devices/{did}/samples", json={"t": 0, "surface_c": 22, "ambient_c": 22}, headers=auth
    )
    assert out.status_code == 200 and out.json()["state"] == "IDLE"
    assert client.get(f"/api/sim/devices/{did}", headers=auth).json()["mode"] == "external"


# ------------------------------------------------------------------ websocket
def test_websocket_feed(client: TestClient) -> None:
    s = client.post("/api/sim/sessions").json()
    h = {"Authorization": f"Bearer {s['token']}"}
    with client.websocket_connect(f"/ws/households/{s['household_id']}?token={s['token']}") as ws:
        assert ws.receive_json() == {"type": "hello", "household_id": s["household_id"]}
        client.post(
            f"/api/sim/devices/{s['device_id']}/samples",
            json={"t": 0, "surface_c": 22, "ambient_c": 22, "presence": False},
            headers=h,
        )
        first = ws.receive_json()
        assert first["type"] == "device_state" and first["simulated"] is True
        assert ws.receive_json()["type"] == "device"  # state_changed None → IDLE


def test_websocket_rejects_bad_token(client: TestClient) -> None:
    s = client.post("/api/sim/sessions").json()
    with (
        pytest.raises(WebSocketDisconnect),
        client.websocket_connect(f"/ws/households/{s['household_id']}?token=bad") as ws,
    ):
        ws.receive_json()
    with (
        pytest.raises(WebSocketDisconnect),
        client.websocket_connect(f"/ws/households/{s['household_id'] + 999}?token={s['token']}") as ws,
    ):
        ws.receive_json()


def test_user_token_for_deleted_user_rejected(
    client: TestClient, auth: dict[str, str], session: Session
) -> None:
    user = session.exec(select(User)).first()
    assert user is not None
    from app.core.security import create_access_token

    tok = create_access_token(999999)
    assert client.get("/api/households", headers={"Authorization": f"Bearer {tok}"}).status_code == 401


# --- Public-repo safety: the dev defaults and the demo login are published --------------------


def test_outside_dev_refuses_published_default_secrets() -> None:
    from app.core.config import Settings
    from app.main import check_production_settings

    check_production_settings(Settings(env="dev"))  # dev defaults are fine in dev
    with pytest.raises(RuntimeError, match="STILLHOT_JWT_SECRET and STILLHOT_TOKEN_PEPPER"):
        check_production_settings(Settings(env="prod"))
    # A real JWT secret alone is not enough: the default pepper is public too.
    with pytest.raises(RuntimeError, match="STILLHOT_TOKEN_PEPPER"):
        check_production_settings(Settings(env="prod", jwt_secret="a-real-long-random-secret"))
    check_production_settings(Settings(env="prod", jwt_secret="real-secret", token_pepper="real-pepper"))


def test_demo_login_is_never_seeded_outside_dev() -> None:
    from app.core.config import Settings
    from app.main import demo_seeding_allowed

    assert demo_seeding_allowed(Settings(env="dev", seed_demo=True)) is True
    assert demo_seeding_allowed(Settings(env="dev", seed_demo=False)) is False
    assert demo_seeding_allowed(Settings(env="prod", seed_demo=True)) is False
