"""Service-level tests: detection bridge, escalation, ingest, notifiers, text, summary, retention, MQTT."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage
from pathlib import Path
from typing import Any

import pytest
from sqlmodel import Session, select

from app.core.config import get_settings
from app.models import (
    Alert,
    Delivery,
    Device,
    Event,
    Feedback,
    Household,
    Member,
    PushSubscription,
    Telemetry,
    utcnow,
)
from app.services import detection, escalation, ingest, mqtt_ingest, retention, summary, text
from app.services.commands import bus
from app.services.hub import hub
from app.services.notify import DeliveryResult, Notification, get_notifier, notifier_status, set_notifier
from app.services.payload_schemas import validate
from tests.conftest import ev

VECTORS = sorted((Path(__file__).resolve().parents[2] / "shared" / "vectors").glob("[0-9][0-9]-*.json"))


# ------------------------------------------------------------- detection bridge
@pytest.mark.parametrize("path", VECTORS, ids=[p.stem for p in VECTORS])
def test_backend_uses_shared_detector_and_passes_vectors(path: Path) -> None:
    v = json.loads(path.read_text())
    _, states, actions, events = detection.run_trace(v["samples"], v["config"])
    assert states == v["expect"]["states"]
    assert actions == v["expect"]["actions"]
    assert events == v["expect"]["events"]


def test_detector_wrapper_and_status_pills() -> None:
    d = detection.Detector()
    out = d.step({"t": 0, "surface_c": 22.0, "ambient_c": 22.0, "presence": False})
    assert out["state"] == "IDLE" and d.inner == "IDLE"
    assert detection.status_for("FAMILY_ALERT") == ("attention", "Attention")
    assert detection.status_for("IDLE", online=False) == ("offline", "Offline")
    assert detection.status_for("???") == ("idle", "Idle")


# ------------------------------------------------------------------- quiet hours
def _m(**kw: Any) -> Member:
    base: dict[str, Any] = {"household_id": 1, "display_name": "X"}
    base.update(kw)
    return Member(**base)


def test_quiet_hours_wrap_midnight() -> None:
    m = _m(quiet_start="22:00", quiet_end="07:00")
    tz = "UTC"
    assert escalation.in_quiet_hours(m, tz, datetime(2026, 1, 1, 23, 0, tzinfo=UTC))
    assert escalation.in_quiet_hours(m, tz, datetime(2026, 1, 1, 6, 59, tzinfo=UTC))
    assert not escalation.in_quiet_hours(m, tz, datetime(2026, 1, 1, 7, 0, tzinfo=UTC))
    end = escalation.quiet_hours_end(m, tz, datetime(2026, 1, 1, 23, 0, tzinfo=UTC))
    assert end == datetime(2026, 1, 2, 7, 0, tzinfo=UTC)


def test_quiet_hours_daytime_window_and_edge_cases() -> None:
    m = _m(quiet_start="13:00", quiet_end="15:00")
    assert escalation.in_quiet_hours(m, "Not/AZone", datetime(2026, 1, 1, 14, 0))  # naive + bad tz → UTC
    assert not escalation.in_quiet_hours(m, "UTC", datetime(2026, 1, 1, 16, 0, tzinfo=UTC))
    assert not escalation.in_quiet_hours(_m(quiet_start="09:00", quiet_end="09:00"), "UTC", utcnow())
    assert not escalation.in_quiet_hours(_m(), "UTC", utcnow())
    now = datetime(2026, 1, 1, 16, 0, tzinfo=UTC)
    assert escalation.quiet_hours_end(m, "UTC", now) == now
    # Timezone-aware: 03:00 UTC is 22:00 in Toronto (winter) → quiet.
    late = _m(quiet_start="21:30", quiet_end="06:00")
    assert escalation.in_quiet_hours(late, "America/Toronto", datetime(2026, 1, 1, 3, 0, tzinfo=UTC))


# ------------------------------------------------------------------- recipients
def test_primary_skips_quiet_member_but_all_includes_everyone(session: Session, dads: Any) -> None:
    hh, _, members = dads
    amina, omar, lena = members
    amina.quiet_start, amina.quiet_end = "00:00", "23:59"
    session.add(amina)
    session.commit()
    now = datetime(2026, 1, 1, 15, 0, tzinfo=UTC)
    hh.timezone = "UTC"
    assert [m.display_name for m in escalation.select_recipients(session, hh, "primary", now)] == ["Omar"]
    assert {m.display_name for m in escalation.select_recipients(session, hh, "all", now)} == {
        "Amina",
        "Omar",
        "Lena",
    }
    # Everyone quiet → first person is still told.
    for m in (omar, lena):
        m.quiet_start, m.quiet_end = "00:00", "23:59"
        session.add(m)
    session.commit()
    assert [m.display_name for m in escalation.select_recipients(session, hh, "primary", now)] == ["Amina"]


def test_sms_only_on_alert_plan_and_with_phone(session: Session, dads: Any) -> None:
    hh, _, _ = dads
    assert escalation.select_recipients(session, hh, "sms", utcnow()) == []
    hh.plan = "alert_plan"
    assert {m.display_name for m in escalation.select_recipients(session, hh, "sms", utcnow())} == {
        "Omar",
        "Lena",
    }


def test_channels_include_push_only_with_subscription(session: Session, dads: Any) -> None:
    _, _, members = dads
    amina = members[0]
    assert escalation.channels_for(session, amina, "primary") == ["inapp", "email"]
    session.add(PushSubscription(member_id=amina.id, endpoint="https://push.example/x", p256dh="k", auth="a"))
    session.commit()
    assert escalation.channels_for(session, amina, "primary") == ["inapp", "push", "email"]
    assert escalation.channels_for(session, amina, "sms") == ["sms"]
    assert escalation.channels_for(session, amina, "ack_info") == ["inapp", "push"]


def test_no_recipients_and_explicit_members(session: Session, dads: Any) -> None:
    hh, _, members = dads
    assert [
        m.id for m in escalation.select_recipients(session, hh, "test", utcnow(), member_ids=[members[1].id])
    ] == [members[1].id]
    for m in members:
        m.receives_alerts = False
        session.add(m)
    session.commit()
    assert escalation.select_recipients(session, hh, "all", utcnow()) == []


# --------------------------------------------------------------------- enqueue
def _alert(session: Session, hh: Household, dev: Device) -> Alert:
    a = Alert(household_id=hh.id, device_id=dev.id)  # type: ignore[arg-type]
    session.add(a)
    session.commit()
    session.refresh(a)
    return a


def test_enqueue_is_idempotent(session: Session, dads: Any) -> None:
    hh, dev, _ = dads
    a = _alert(session, hh, dev)
    first = escalation.enqueue(
        session, hh, "primary", alert=a, ctx=escalation.StepContext(hot_s=480, absent_s=300)
    )
    again = escalation.enqueue(session, hh, "primary", alert=a)
    assert len(first) == 2  # inapp + email for Amina
    assert again == []
    assert "hot for 8 minutes" in first[0].body
    assert session.exec(select(Delivery)).all().__len__() == 2


def test_rearm_round_gets_new_dedupe_scope(session: Session, dads: Any) -> None:
    hh, dev, _ = dads
    a = _alert(session, hh, dev)
    escalation.enqueue(session, hh, "primary", alert=a)
    a.rearm_count = 1
    assert len(escalation.enqueue(session, hh, "primary", alert=a)) == 2


def test_ladder_gated_when_acknowledged(session: Session, dads: Any) -> None:
    hh, dev, _ = dads
    a = _alert(session, hh, dev)
    a.status = "acknowledged"
    assert escalation.enqueue(session, hh, "all", alert=a) == []
    with pytest.raises(ValueError):
        escalation.enqueue(session, hh, "test")  # no scope and no alert


def test_non_urgent_deferred_until_quiet_hours_end(session: Session, dads: Any) -> None:
    hh, _, members = dads
    hh.timezone = "UTC"
    amina = members[0]
    amina.quiet_start, amina.quiet_end = "22:00", "07:00"
    session.add(amina)
    session.commit()
    now = datetime(2026, 1, 1, 23, 30, tzinfo=UTC)
    created = escalation.enqueue(session, hh, "battery", scope="x", now=now)
    assert created and all(d.due_at == datetime(2026, 1, 2, 7, 0, tzinfo=UTC) for d in created)
    assert all(not d.urgent for d in created)
    assert escalation.process_due(session, now=now) == 0  # not due yet


def test_process_due_sends_and_cancel(session: Session, dads: Any) -> None:
    hh, dev, _ = dads
    a = _alert(session, hh, dev)
    escalation.enqueue(session, hh, "primary", alert=a)
    assert escalation.process_due(session) == 2
    assert {d.status for d in session.exec(select(Delivery)).all()} == {"sent"}
    assert get_notifier("email").outbox[-1]["Subject"] == "Dad's stove is still hot"  # type: ignore[attr-defined]
    assert any(m.get("type") == "notification" for _, m in hub.published)
    escalation.enqueue(session, hh, "all", alert=a)
    assert escalation.cancel_pending_ladder(session, a, "test") >= 1


def test_process_due_cancels_when_alert_acknowledged_meanwhile(session: Session, dads: Any) -> None:
    hh, dev, _ = dads
    a = _alert(session, hh, dev)
    escalation.enqueue(session, hh, "all", alert=a)
    a.status = "acknowledged"
    session.add(a)
    session.commit()
    escalation.process_due(session)
    assert {d.status for d in session.exec(select(Delivery)).all()} == {"cancelled"}


class _Flaky:
    channel = "email"

    def __init__(self, mode: str) -> None:
        self.mode = mode
        self.calls = 0

    def send(self, n: Notification) -> DeliveryResult:
        self.calls += 1
        if self.mode == "raise":
            raise RuntimeError("boom")
        return DeliveryResult(ok=False, detail="provider down")


def test_failed_delivery_retries_then_fails(session: Session, dads: Any) -> None:
    hh, dev, _ = dads
    original = get_notifier("email")
    flaky = _Flaky("raise")
    set_notifier("email", flaky)
    try:
        a = _alert(session, hh, dev)
        escalation.enqueue(session, hh, "primary", alert=a)
        now = utcnow()
        for i in range(5):
            escalation.process_due(session, now=now + timedelta(minutes=10 * i))
        email = session.exec(select(Delivery).where(Delivery.channel == "email")).one()
        assert email.status == "failed" and email.attempts == escalation.MAX_ATTEMPTS
        assert flaky.calls == escalation.MAX_ATTEMPTS
    finally:
        set_notifier("email", original)


def test_member_removed_and_skipped_channel(session: Session, dads: Any) -> None:
    hh, dev, members = dads
    a = _alert(session, hh, dev)
    session.add(
        Delivery(
            household_id=hh.id,
            member_id=members[0].id,
            step="primary",
            channel="push",
            title="t",  # type: ignore[arg-type]
            body="b",
            dedupe_key="k-push",
            alert_id=a.id,
        )
    )
    session.commit()
    escalation.process_due(session)
    d = session.exec(select(Delivery).where(Delivery.dedupe_key == "k-push")).one()
    assert d.status == "skipped" and "push subscription" in (d.status_reason or "")


def test_claim_is_exclusive_and_stale_recovery(session: Session, dads: Any) -> None:
    hh, _dev, members = dads
    d = Delivery(
        household_id=hh.id,
        member_id=members[0].id,
        step="test",
        channel="inapp",
        title="t",
        body="b",  # type: ignore[arg-type]
        dedupe_key="k1",
    )
    session.add(d)
    session.commit()
    assert escalation._claim(session, d.id) is True  # type: ignore[arg-type]
    assert escalation._claim(session, d.id) is False  # type: ignore[arg-type]
    assert escalation.recover_stale(session, now=utcnow() + timedelta(minutes=5)) == 1
    session.refresh(d)
    assert d.status == "pending"


# -------------------------------------------------------------------- watchdog
def test_watchdog_lost_contact_during_alert_and_offline_notice(session: Session, dads: Any) -> None:
    hh, dev, _ = dads
    dev.online, dev.last_seen_at = True, utcnow() - timedelta(minutes=10)
    session.add(dev)
    session.commit()
    a = _alert(session, hh, dev)
    assert escalation.run_watchdog(session) == 1
    session.refresh(dev)
    assert dev.online is False
    steps = {d.step for d in session.exec(select(Delivery).where(Delivery.alert_id == a.id)).all()}
    assert steps == {"lost_contact"}
    kinds = [e.kind for e in session.exec(select(Event)).all()]
    assert "lost_contact" in kinds
    # Long offline → one non-urgent notice, deduped.
    later = utcnow() + timedelta(hours=1)
    escalation.run_watchdog(session, now=later)
    escalation.run_watchdog(session, now=later)
    assert (
        len(session.exec(select(Delivery).where(Delivery.step == "offline")).all()) == 2
    )  # inapp + email, once


def test_watchdog_plain_offline(session: Session, dads: Any) -> None:
    _, dev, _ = dads
    dev.online, dev.last_seen_at = True, utcnow() - timedelta(minutes=10)
    session.add(dev)
    session.commit()
    escalation.run_watchdog(session)
    assert [e.kind for e in session.exec(select(Event)).all()] == ["device_offline"]


# ---------------------------------------------------------------------- ingest
def _run(session: Session, dev: Device, events: list[dict[str, Any]]) -> int:
    return ingest.apply_device_events(session, dev, events)


def test_full_alert_lifecycle_via_device_events(session: Session, dads: Any) -> None:
    _hh, dev, members = dads
    _run(
        session,
        dev,
        [
            ev(1, 100, "state_changed", "HEATING", kind="event", **{"from": "IDLE", "to": "HEATING"}),
            ev(
                2,
                130,
                "state_changed",
                "COOKING_ATTENDED",
                kind="event",
                **{"from": "HEATING", "to": "COOKING_ATTENDED"},
            ),
            ev(3, 710, "local_alert_start", "LOCAL_ALERT", absent_s=300),
            ev(4, 890, "notify_primary", "FAMILY_ALERT", absent_s=480),
            ev(5, 1010, "notify_all", "FAMILY_ALERT", absent_s=600),
        ],
    )
    alert = ingest.active_alert(session, dev)
    assert alert is not None and alert.highest_step == "all"
    primary = session.exec(
        select(Delivery).where(Delivery.step == "primary", Delivery.channel == "inapp")
    ).one()
    assert "hot for 13 minutes" in primary.body  # HEATING at t=100, primary at t=890 → 790 s
    # duplicate redelivery is ignored
    assert _run(session, dev, [ev(5, 1010, "notify_all", "FAMILY_ALERT")]) == 0
    escalation.process_due(session)  # the worker delivers within ~1 s in production
    ingest.acknowledge(session, alert, "calling", members[0])
    assert ingest.acknowledge(session, alert, "acknowledge", members[1]).ack_kind == "calling"  # first wins
    # The seeded demo device is a virtual device, so the command reaches the simulator directly.
    from app.sim.engine import engine as sim_engine

    vd = sim_engine.get(dev.id)  # type: ignore[arg-type]
    assert vd is not None and vd.pending_commands == ["calling"]
    ack_info = session.exec(select(Delivery).where(Delivery.step == "ack_info")).all()
    assert {d.member_id for d in ack_info} == {members[1].id, members[2].id}
    assert "Amina is calling" in ack_info[0].title
    _run(
        session,
        dev,
        [
            ev(6, 1300, "alert_resolved", "COOKING_ATTENDED", kind="event", by="presence"),
            ev(7, 1300, "notify_resolved", "COOKING_ATTENDED", by="presence"),
            ev(8, 1900, "state_changed", "IDLE", kind="event", **{"from": "COOLING", "to": "IDLE"}),
        ],
    )
    session.refresh(alert)
    assert alert.status == "resolved" and alert.resolved_by == "presence"
    with pytest.raises(ingest.IngestError):
        ingest.acknowledge(session, alert, "acknowledge", members[0])
    kinds = [e.kind for e in session.exec(select(Event).order_by(Event.id)).all()]
    assert kinds == [
        "cooking_started",
        "alert_local",
        "alert_family",
        "alert_family",
        "alert_acknowledged",
        "alert_resolved",
        "cooking_ended",
    ]
    ended = session.exec(select(Event).where(Event.kind == "cooking_ended")).one()
    assert "30 minutes" in ended.text


def test_notify_without_start_opens_alert_and_ack_from_device(session: Session, dads: Any) -> None:
    _, dev, _ = dads
    _run(session, dev, [ev(1, 500, "notify_primary", "FAMILY_ALERT", queued=True)])
    alert = ingest.active_alert(session, dev)
    assert alert is not None
    d = session.exec(select(Delivery).where(Delivery.step == "primary", Delivery.channel == "inapp")).one()
    assert d.late and "Delivered late" in d.body
    _run(session, dev, [ev(2, 600, "acknowledged", "ACKNOWLEDGED", kind="event", kind_="x")])
    session.refresh(alert)
    assert alert.status == "acknowledged"
    assert bus.drain(dev.serial) == []  # device-originated ack is not echoed back
    _run(session, dev, [ev(3, 700, "notify_all", "ACKNOWLEDGED")])  # gated
    assert not session.exec(select(Delivery).where(Delivery.step == "all")).all()
    _run(session, dev, [ev(4, 1500, "rearmed", "LOCAL_ALERT", kind="event")])
    session.refresh(alert)
    assert alert.status == "open" and alert.rearm_count == 1


def test_urgent_fault_during_alert_resolves_and_tells_everyone(session: Session, dads: Any) -> None:
    _, dev, _ = dads
    _run(
        session,
        dev,
        [
            ev(1, 710, "local_alert_start", "LOCAL_ALERT"),
            ev(2, 830, "sensor_fault", "SENSOR_FAULT", kind="event"),
            ev(3, 830, "notify_fault", "SENSOR_FAULT", urgent=True),
            ev(4, 1030, "sensor_recovered", "HEATING", kind="event"),
        ],
    )
    alert = session.exec(select(Alert)).one()
    assert alert.status == "resolved" and alert.resolved_by == "sensor_fault"
    urgent = session.exec(select(Delivery).where(Delivery.step == "fault_urgent")).all()
    assert len({d.member_id for d in urgent}) == 3
    assert not session.exec(select(Delivery).where(Delivery.step == "resolved")).all()


def test_non_urgent_fault_goes_to_primary(session: Session, dads: Any) -> None:
    _, dev, members = dads
    _run(session, dev, [ev(1, 330, "notify_fault", "SENSOR_FAULT", urgent=False)])
    rows = session.exec(select(Delivery).where(Delivery.step == "fault")).all()
    assert {d.member_id for d in rows} == {members[0].id}


def test_unknown_and_ignored_events(session: Session, dads: Any) -> None:
    _, dev, _ = dads
    assert (
        _run(
            session,
            dev,
            [ev(1, 1, "presence_ignored", kind="event", blip_t=1), ev(2, 1, "deliver_queued", count=1)],
        )
        == 2
    )
    assert session.exec(select(Event)).all() == []  # presence is never logged


def test_unclaimed_device_rejected(session: Session) -> None:
    dev = Device(serial="x-1", token_hash="h")
    session.add(dev)
    session.commit()
    with pytest.raises(ingest.IngestError):
        ingest.apply_device_events(session, dev, [ev(1, 1, "local_alert_start")])


def test_status_unplugged_battery_and_lwt(session: Session, dads: Any) -> None:
    _, dev, _ = dads
    ingest.touch_device(session, dev)
    ingest.apply_status(
        session,
        dev,
        {
            "device_id": dev.serial,
            "online": True,
            "unplugged": True,
            "battery_pct": 9,
            "power": "battery",
            "fw": "1.0.0",
        },
    )
    ingest.apply_status(
        session, dev, {"device_id": dev.serial, "online": True, "unplugged": True, "battery_pct": 8}
    )
    kinds = sorted(e.kind for e in session.exec(select(Event)).all())
    assert kinds == ["battery_low", "device_unplugged"]  # once per day each
    assert dev.firmware_version == "1.0.0" and dev.power == "battery"
    steps = sorted({d.step for d in session.exec(select(Delivery)).all()})
    assert steps == ["battery", "unplugged"]
    ingest.apply_status(session, dev, {"device_id": dev.serial, "online": False})
    session.refresh(dev)
    assert dev.online is False
    ingest.touch_device(session, dev)
    assert session.exec(select(Event).where(Event.kind == "device_online")).first() is not None


def test_telemetry_and_feedback_trace(session: Session, dads: Any) -> None:
    hh, dev, _ = dads
    for t in range(0, 100, 10):
        ingest.record_telemetry(
            session,
            dev,
            {
                "t": t,
                "surface_c": 100.0,
                "ambient_c": 22.0,
                "presence": False,
                "state": "UNATTENDED_HOT",
                "absent_s": t,
                "battery_pct": 80,
            },
        )
    assert dev.state == "UNATTENDED_HOT" and dev.battery_pct == 80
    a = _alert(session, hh, dev)
    fb = ingest.record_feedback(session, a, "real", "Dad forgot the soup")
    assert fb.label == "real" and len(fb.trace) == 10 and fb.detector_version == detection.VERSION
    fb2 = ingest.record_feedback(session, a, "false_alarm", None)
    assert fb2.id == fb.id and session.exec(select(Feedback)).all().__len__() == 1


# --------------------------------------------------------------------- notifiers
def _n(**kw: Any) -> Notification:
    base: dict[str, Any] = dict(
        household_id=1,
        member_id=1,
        member_name="A",
        step="primary",
        title="T",
        body="B",
        urgent=True,
        idempotency_key="a1r0:primary:1:email",
    )
    base.update(kw)
    return Notification(**base)


def test_email_console_and_smtp_failure(monkeypatch: pytest.MonkeyPatch) -> None:
    email = get_notifier("email")
    assert email.send(_n()).skipped
    r = email.send(_n(email="a@example.com"))
    assert r.ok and "console" in r.detail
    msg: EmailMessage = email.outbox[-1]  # type: ignore[attr-defined]
    assert "a1r0.primary.1.email" in msg["Message-ID"]
    assert "not a certified safety device" in msg.get_content()
    monkeypatch.setattr(get_settings(), "smtp_host", "127.0.0.1")
    monkeypatch.setattr(get_settings(), "smtp_port", 9)  # nothing listens here

    def boom(*a: Any, **k: Any) -> Any:
        raise OSError("refused")

    monkeypatch.setattr("smtplib.SMTP", boom)
    r = email.send(_n(email="a@example.com"))
    assert not r.ok and "smtp error" in r.detail
    assert notifier_status()["email"] == "smtp"


def test_email_smtp_success(monkeypatch: pytest.MonkeyPatch) -> None:
    sent: list[Any] = []

    class FakeSMTP:
        def __init__(self, *a: Any, **k: Any) -> None: ...
        def __enter__(self) -> FakeSMTP:
            return self

        def __exit__(self, *a: Any) -> None: ...
        def send_message(self, m: Any) -> None:
            sent.append(m)

    monkeypatch.setattr(get_settings(), "smtp_host", "mailpit")
    monkeypatch.setattr("smtplib.SMTP", FakeSMTP)
    assert get_notifier("email").send(_n(email="a@example.com")).ok
    assert len(sent) == 1


def test_sms_stub_and_push_not_configured() -> None:
    sms = get_notifier("sms")
    assert sms.send(_n()).skipped
    r = sms.send(_n(phone="+1-555-0100"))
    assert r.ok and "stub" in r.detail.lower()
    push = get_notifier("push")
    assert push.send(_n()).skipped
    r = push.send(_n(push_subscriptions=[{"endpoint": "e", "p256dh": "k", "auth": "a"}]))
    assert r.skipped and "VAPID" in r.detail
    assert "not configured" in notifier_status()["push"]


def test_push_with_vapid_uses_topic_header(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[dict[str, Any]] = []
    monkeypatch.setattr(get_settings(), "vapid_private_key", "priv")
    monkeypatch.setattr(get_settings(), "vapid_public_key", "pub")
    import pywebpush

    monkeypatch.setattr(pywebpush, "webpush", lambda **kw: calls.append(kw))
    r = get_notifier("push").send(_n(push_subscriptions=[{"endpoint": "e", "p256dh": "k", "auth": "a"}]))
    assert r.ok and calls[0]["headers"]["Topic"].startswith("a1r0-primary")


# -------------------------------------------------------------------------- text
def test_copy_never_uses_banned_words() -> None:
    steps = [
        "primary",
        "all",
        "sms",
        "resolved",
        "fault",
        "fault_urgent",
        "lost_contact",
        "offline",
        "unplugged",
        "battery",
        "ack_info",
        "test",
        "local",
    ]
    for step in steps:
        for kind in (None, "calling", "false_alarm"):
            title, body = text.notify_text(
                step, "Dad", 600, 300, by="cooling", who="Amina", ack_kind=kind, late=True
            )
            lowered = (title + body).lower()
            assert not any(w in lowered for w in text.BANNED_WORDS), (step, title, body)
    with pytest.raises(ValueError):
        text.notify_text("nope", "Dad")
    now = datetime(2026, 1, 1, 22, 12, tzinfo=UTC)
    kinds = [
        "cooking_started",
        "cooking_ended",
        "alert_local",
        "alert_family",
        "alert_acknowledged",
        "alert_resolved",
        "alert_rearmed",
        "sensor_fault",
        "sensor_recovered",
        "device_offline",
        "device_online",
        "device_unplugged",
        "battery_low",
        "test_alert",
        "device_claimed",
        "consent_recorded",
        "feedback",
        "lost_contact",
        "something_else",
    ]
    for k in kinds:
        assert not any(w in text.timeline_text(k, "Dad", now, "UTC").lower() for w in text.BANNED_WORDS)


def test_text_helpers() -> None:
    assert text.clock(datetime(2026, 1, 1, 22, 12, tzinfo=UTC), "America/Toronto") == "5:12 pm"
    assert text.clock(datetime(2026, 1, 1, 0, 5), "Bad/Zone") == "12:05 am"
    assert (
        text.minutes(None) == "a few minutes"
        and text.minutes(30) == "1 minute"
        and text.minutes(600) == "10 minutes"
    )
    assert (
        text.possessive("Dad") == "Dad's"
        and text.possessive("Agnes") == "Agnes'"
        and text.possessive("You") == "Your"
    )
    assert text.timeline_text("cooking_started", "Dad", utcnow(), "UTC", attended=False).endswith(
        "got hot at " + text.clock(utcnow(), "UTC") + "."
    )
    # Self-buyers read their own timeline: "You were", never "You was".
    assert text.timeline_text("cooking_started", "Dad", utcnow(), "UTC").endswith("Dad was in the kitchen.")
    assert text.timeline_text("cooking_started", "You", utcnow(), "UTC").endswith("You were in the kitchen.")


# ------------------------------------------------------------- summary & retention
def test_weekly_summary(session: Session, dads: Any) -> None:
    hh, dev, _ = dads
    base = {"household_id": hh.id, "device_id": dev.id, "text": "x"}
    rows = [
        Event(kind="cooking_started", data={"attended": True}, **base),
        Event(kind="cooking_started", data={"attended": False}, **base),
        Event(kind="alert_local", **base),
        Event(kind="alert_resolved", data={"by": "button"}, **base),
        Event(kind="device_offline", **base),
    ]
    for r in rows:
        session.add(r)
    session.commit()
    s = summary.weekly_summary(session, hh)
    assert (s.cooking_sessions, s.attended_sessions, s.chimes, s.family_alerts) == (2, 1, 1, 0)
    assert "gentle reminder" in s.headline and "never minute-by-minute" in s.body
    session.add(Event(kind="alert_family", alert_id=None, **base))
    session.add(Event(kind="feedback", data={"label": "false_alarm"}, **base))
    session.add(Event(kind="alert_resolved", data={"by": "cooling"}, **base))
    session.commit()
    s = summary.weekly_summary(session, hh)
    assert s.family_alerts == 1 and s.false_alarms == 1 and "asked the family" in s.headline


def test_calm_summary(session: Session, dads: Any) -> None:
    assert summary.weekly_summary(session, dads[0]).headline == "A calm week in Dad's kitchen"


def test_retention_purges_old_telemetry_and_expired_sandboxes(session: Session, dads: Any) -> None:
    _, dev, _ = dads
    old = utcnow() - timedelta(days=8)
    session.add(Telemetry(device_id=dev.id, ts=old, t=1, state="IDLE"))  # type: ignore[arg-type]
    session.add(Telemetry(device_id=dev.id, t=2, state="IDLE"))  # type: ignore[arg-type]
    sb = Household(name="Simulator sandbox", sandbox=True, created_at=utcnow() - timedelta(hours=5))
    session.add(sb)
    session.commit()
    session.refresh(sb)
    session.add(Member(household_id=sb.id, display_name="A"))  # type: ignore[arg-type]
    session.add(Device(serial="sim-old", household_id=sb.id, token_hash="h", simulated=True))
    session.commit()
    counts = retention.purge(session)
    assert counts["telemetry"] == 1 and counts["sandboxes"] == 1
    assert session.get(Household, sb.id) is None
    assert len(session.exec(select(Telemetry)).all()) == 1


# -------------------------------------------------------------------------- MQTT
def test_schema_validation() -> None:
    good = {
        "device_id": "demo-0001",
        "seq": 1,
        "t": 10,
        "surface_c": 22.0,
        "ambient_c": 21.0,
        "presence": False,
        "state": "IDLE",
    }
    assert validate("telemetry", good) == []
    assert validate("telemetry", {**good, "state": "ON_FIRE"})
    assert validate("status", {"device_id": "demo-0001"})  # online missing


def test_mqtt_handle_message(session: Session, dads: Any) -> None:
    _, dev, _ = dads
    tel = {
        "device_id": dev.serial,
        "seq": 1,
        "t": 10,
        "surface_c": 30.0,
        "ambient_c": 22.0,
        "presence": True,
        "state": "IDLE",
    }
    assert mqtt_ingest.handle_message(f"stillhot/{dev.serial}/telemetry", json.dumps(tel).encode()) == "ok"
    evt = {
        "device_id": dev.serial,
        "boot_id": "b",
        "seq": 1,
        "t": 10,
        "kind": "action",
        "type": "local_alert_start",
        "state": "LOCAL_ALERT",
    }
    assert mqtt_ingest.handle_message(f"stillhot/{dev.serial}/event", json.dumps(evt).encode()) == "ok"
    st = {"device_id": dev.serial, "online": True, "battery_pct": 50}
    assert mqtt_ingest.handle_message(f"stillhot/{dev.serial}/status", json.dumps(st).encode()) == "ok"
    assert mqtt_ingest.handle_message("other/topic", b"{}") == "ignored-topic"
    assert mqtt_ingest.handle_message(f"stillhot/{dev.serial}/telemetry", b"{not json") == "bad-json"
    assert mqtt_ingest.handle_message(f"stillhot/{dev.serial}/telemetry", b'{"device_id": "x"}') == "invalid"
    assert (
        mqtt_ingest.handle_message("stillhot/other-dev/telemetry", json.dumps(tel).encode())
        == "device-mismatch"
    )
    ghost = {**tel, "device_id": "ghost-0001"}
    assert (
        mqtt_ingest.handle_message("stillhot/ghost-0001/telemetry", json.dumps(ghost).encode())
        == "unknown-device"
    )
    session.expire_all()
    assert session.exec(select(Alert)).first() is not None


def test_command_bus_sinks() -> None:
    received: list[str] = []

    def failing(serial: str, msg: dict[str, Any]) -> bool:
        raise RuntimeError("x")

    def ok(serial: str, msg: dict[str, Any]) -> bool:
        received.append(msg["command"])
        return True

    bus.add_sink(failing)
    bus.add_sink(ok)
    try:
        bus.send("d1", "acknowledge")
        assert received == ["acknowledge"] and bus.drain("d1") == []
    finally:
        bus.remove_sink(failing)
        bus.remove_sink(ok)
    bus.send("d2", "identify")
    assert bus.drain("d2")[0]["command"] == "identify"


def test_device_restart_closes_stale_alert_and_allows_a_new_one(session: Session, dads: Any) -> None:
    _, dev, _ = dads
    _run(
        session,
        dev,
        [
            ev(1, 710, "local_alert_start", "LOCAL_ALERT", boot="boot-a"),
            ev(2, 890, "notify_primary", "FAMILY_ALERT", boot="boot-a"),
        ],
    )
    first = ingest.active_alert(session, dev)
    assert first is not None
    # Reboot: the fresh detector starts at IDLE and later raises a new alert.
    _run(
        session,
        dev,
        [
            ev(1, 0, "state_changed", "IDLE", kind="event", boot="boot-b", **{"from": None, "to": "IDLE"}),
            ev(2, 300, "local_alert_start", "LOCAL_ALERT", boot="boot-b"),
            ev(3, 480, "notify_primary", "FAMILY_ALERT", boot="boot-b"),
        ],
    )
    session.refresh(first)
    assert first.status == "resolved" and first.resolved_by == "device_restarted"
    second = ingest.active_alert(session, dev)
    assert second is not None and second.id != first.id
    assert (
        len(
            session.exec(
                select(Delivery).where(Delivery.alert_id == second.id, Delivery.step == "primary")
            ).all()
        )
        == 2
    )
    assert not session.exec(select(Delivery).where(Delivery.step == "resolved")).all()  # no false "all good"
    texts = [e.text for e in session.exec(select(Event).where(Event.kind == "device_restarted")).all()]
    assert texts and "restarted" in texts[0]
