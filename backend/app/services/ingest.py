"""Device ingest: telemetry, detector events/actions and status → database,
timeline, alerts, deliveries and the live feed.

Real devices (MQTT or HTTPS) and simulated devices go through exactly this
code path, so the simulator exercises the production logic.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select

from app.core.logging import get_logger
from app.models import Alert, Device, Feedback, Household, IngestedEvent, Member, Telemetry, utcnow
from app.services import detection, escalation
from app.services.commands import bus
from app.services.hub import hub
from app.services.serialize import alert_out, device_out
from app.services.timeline import add_event

log = get_logger("ingest")

HOT_STATES = (
    "COOKING_ATTENDED",
    "UNATTENDED_HOT",
    "LOCAL_ALERT",
    "FAMILY_ALERT",
    "ACKNOWLEDGED",
    "COOLING",
)
STEP_FOR_ACTION = {"notify_primary": "primary", "notify_all": "all", "notify_sms": "sms"}


class IngestError(ValueError):
    pass


# ------------------------------------------------------------------ helpers
def _household(session: Session, device: Device) -> Household:
    if device.household_id is None:
        raise IngestError("device is not claimed by a household")
    hh = session.get(Household, device.household_id)
    if hh is None:  # pragma: no cover - FK guarantees this
        raise IngestError("household missing")
    return hh


def publish_alert(household: Household, alert: Alert) -> None:
    assert household.id is not None
    hub.publish(household.id, {"type": "alert", "alert": alert_out(alert, household)})


def active_alert(session: Session, device: Device) -> Alert | None:
    return session.exec(
        select(Alert)
        .where(Alert.device_id == device.id)
        .where(col(Alert.status).in_(("open", "acknowledged")))
        .order_by(col(Alert.id).desc())
    ).first()


def touch_device(session: Session, device: Device) -> None:
    now = utcnow()
    came_back = not device.online and device.offline_since is not None
    device.online = True
    device.offline_since = None
    device.last_seen_at = now
    session.add(device)
    session.commit()
    if came_back and device.household_id is not None:
        add_event(session, _household(session, device), "device_online", device=device)


def _hot_s(device: Device, t: int) -> int | None:
    return None if device.cooking_since_t is None else max(0, t - device.cooking_since_t)


# ---------------------------------------------------------------- telemetry
def record_telemetry(
    session: Session, device: Device, tel: dict[str, Any], extra: dict[str, Any] | None = None
) -> None:
    assert device.id is not None
    session.add(
        Telemetry(
            device_id=device.id,
            t=int(tel["t"]),
            surface_c=tel.get("surface_c"),
            ambient_c=tel.get("ambient_c"),
            presence=bool(tel.get("presence")),
            state=str(tel["state"]),
        )
    )
    device.state = str(tel["state"])
    device.surface_c = tel.get("surface_c")
    device.ambient_c = tel.get("ambient_c")
    if tel.get("absent_s") is not None:
        device.absent_s = int(tel["absent_s"])
    if tel.get("battery_pct") is not None:
        device.battery_pct = int(tel["battery_pct"])
    session.add(device)
    session.commit()
    if device.household_id is not None:
        pill, label = detection.status_for(device.state, True)
        msg: dict[str, Any] = {
            "type": "device_state",
            "device_id": device.id,
            "state": device.state,
            "status": pill,
            "status_label": label,
            "t": int(tel["t"]),
            "surface_c": device.surface_c,
            "ambient_c": device.ambient_c,
            "presence": bool(tel.get("presence")),
            "absent_s": device.absent_s,
            "simulated": device.simulated,
        }
        if extra:
            msg.update(extra)
        hub.publish(device.household_id, msg)


# ------------------------------------------------------------------- events
def _first_time(session: Session, device: Device, boot_id: str, seq: int) -> bool:
    assert device.id is not None
    try:
        with session.begin_nested():
            session.add(IngestedEvent(device_id=device.id, boot_id=boot_id, seq=seq))
        return True
    except IntegrityError:
        return False


def apply_device_events(session: Session, device: Device, events: list[dict[str, Any]]) -> int:
    """Apply detector events/actions in order. Duplicates are dropped."""
    household = _household(session, device)
    accepted = 0
    for ev in events:
        boot = str(ev["boot_id"])
        if boot != device.boot_id:
            if device.boot_id is not None:
                on_device_restart(session, household, device)
            device.boot_id = boot
            session.add(device)
            session.commit()
        if not _first_time(session, device, boot, int(ev["seq"])):
            continue
        session.commit()
        accepted += 1
        _apply_one(session, household, device, ev)
    return accepted


def _apply_one(session: Session, household: Household, device: Device, ev: dict[str, Any]) -> None:
    etype = str(ev["type"])
    t = int(ev["t"])
    data: dict[str, Any] = ev.get("data") or {}
    late = bool(ev.get("queued"))

    if etype == "state_changed":
        _on_state_change(session, household, device, data.get("from"), str(data.get("to")), t)
        return

    if etype == "local_alert_start":
        alert = active_alert(session, device)
        if alert is None:
            assert household.id is not None and device.id is not None
            alert = Alert(
                household_id=household.id, device_id=device.id, opened_t=t, hot_since_t=device.cooking_since_t
            )
            session.add(alert)
            session.commit()
            session.refresh(alert)
            add_event(
                session,
                household,
                "alert_local",
                device=device,
                alert=alert,
                severity="attention",
                absent_s=data.get("absent_s", device.absent_s),
            )
            publish_alert(household, alert)
        return

    if etype == "rearmed":
        alert = active_alert(session, device)
        if alert is not None:
            alert.status = "open"
            alert.rearm_count += 1
            alert.acknowledged_at = None
            alert.ack_kind = None
            alert.acknowledged_by_member_id = None
            session.add(alert)
            session.commit()
            add_event(session, household, "alert_rearmed", device=device, alert=alert, severity="attention")
            publish_alert(household, alert)
        return

    if etype in STEP_FOR_ACTION:
        step = STEP_FOR_ACTION[etype]
        alert = active_alert(session, device)
        if alert is None:  # we missed the start (e.g. backend restarted); open it now
            assert household.id is not None and device.id is not None
            alert = Alert(
                household_id=household.id, device_id=device.id, opened_t=t, hot_since_t=device.cooking_since_t
            )
            session.add(alert)
            session.commit()
            session.refresh(alert)
        if alert.status != "open":
            return  # acknowledged: the ladder is paused (backend gate, ADR 0004)
        order = list(escalation.LADDER_STEPS)
        if alert.highest_step not in order or order.index(step) > order.index(alert.highest_step):
            alert.highest_step = step
            session.add(alert)
            session.commit()
        ctx = escalation.StepContext(
            hot_s=data.get("hot_s", _hot_s(device, t)),
            absent_s=data.get("absent_s", device.absent_s),
            late=late,
        )
        created = escalation.enqueue(session, household, step, alert=alert, ctx=ctx)
        names = _names(session, created)
        if names:
            add_event(
                session,
                household,
                "alert_family",
                device=device,
                alert=alert,
                severity="attention",
                names=names,
                step=step,
                dedupe_key=f"a{alert.id}r{alert.rearm_count}:{step}",
            )
        publish_alert(household, alert)
        return

    if etype == "acknowledged":
        alert = active_alert(session, device)
        if alert is not None and alert.status == "open":
            acknowledge(session, alert, str(data.get("kind", "acknowledge")), member=None, via="device")
        return

    if etype == "alert_resolved":
        alert = active_alert(session, device)
        if alert is not None:
            resolve(session, household, device, alert, str(data.get("by", "presence")))
        return

    if etype == "sensor_fault":
        add_event(session, household, "sensor_fault", device=device, severity="attention")
        return

    if etype == "notify_fault":
        alert = active_alert(session, device)
        if data.get("urgent") and alert is not None:
            escalation.enqueue(
                session, household, "fault_urgent", alert=alert, ctx=escalation.StepContext(late=late)
            )
            resolve(session, household, device, alert, "sensor_fault", notify=False)
        else:
            escalation.enqueue(
                session,
                household,
                "fault",
                scope=f"d{device.id}:fault:{ev['boot_id']}:{t}",
                ctx=escalation.StepContext(late=late),
            )
        return

    if etype == "sensor_recovered":
        add_event(session, household, "sensor_recovered", device=device, severity="resolved")
        return
    # local_alert_stop, notify_resolved, deliver_queued, presence_ignored, high_heat,
    # link_lost/restored, command_*: no server-side effect (presence is never
    # logged: StillHot records cooking events, not people's movements).


def _names(session: Session, deliveries: list[Any]) -> str:
    ids: list[int] = []
    for d in deliveries:
        if d.member_id not in ids:
            ids.append(d.member_id)
    names = [m.display_name for m in (session.get(Member, i) for i in ids) if m is not None]
    if len(names) <= 2:
        return " and ".join(names)
    return ", ".join(names[:-1]) + f" and {names[-1]}"


def _on_state_change(
    session: Session, household: Household, device: Device, frm: Any, to: str, t: int
) -> None:
    device.state = to
    if to == "HEATING" and device.cooking_since_t is None:
        device.cooking_since_t = t
    if frm == "HEATING" and to in ("COOKING_ATTENDED", "UNATTENDED_HOT", "LOCAL_ALERT", "COOLING"):
        attended = to == "COOKING_ATTENDED"
        add_event(session, household, "cooking_started", device=device, attended=attended)
    if to == "IDLE" and frm in HOT_STATES:
        add_event(
            session,
            household,
            "cooking_ended",
            device=device,
            duration_s=_hot_s(device, t),
            severity="resolved",
        )
    if to == "IDLE":
        device.cooking_since_t = None
    session.add(device)
    session.commit()
    hub.publish(household.id or 0, {"type": "device", "device": device_out(device)})


def on_device_restart(session: Session, household: Household, device: Device) -> None:
    """The firmware rebooted (power blip, update, simulator restart).

    Its detector starts fresh, so any alert the backend still holds open is
    stale: close it as ``device_restarted`` (no "all good" message, because
    nothing was resolved) and let the fresh detector open a new alert if the
    stove is still hot with no one around.
    """
    device.cooking_since_t = None
    session.add(device)
    session.commit()
    alert = active_alert(session, device)
    add_event(session, household, "device_restarted", device=device, severity="info")
    if alert is not None:
        resolve(session, household, device, alert, "device_restarted", notify=False)


# ------------------------------------------------------------ alert actions
def resolve(
    session: Session, household: Household, device: Device, alert: Alert, by: str, notify: bool = True
) -> None:
    alert.status = "resolved"
    alert.resolved_by = by
    alert.resolved_at = utcnow()
    session.add(alert)
    session.commit()
    escalation.cancel_pending_ladder(session, alert, f"resolved by {by}")
    if notify:
        escalation.enqueue(session, household, "resolved", alert=alert, ctx=escalation.StepContext(by=by))
    add_event(session, household, "alert_resolved", device=device, alert=alert, severity="resolved", by=by)
    publish_alert(household, alert)


def acknowledge(session: Session, alert: Alert, kind: str, member: Member | None, via: str = "app") -> Alert:
    if alert.status == "resolved":
        raise IngestError("alert already resolved")
    household = session.get(Household, alert.household_id)
    device = session.get(Device, alert.device_id)
    assert household is not None and device is not None
    if alert.status == "acknowledged":
        return alert  # idempotent: first acknowledgement wins
    alert.status = "acknowledged"
    alert.ack_kind = kind
    alert.acknowledged_at = utcnow()
    alert.acknowledged_by_member_id = member.id if member else None
    session.add(alert)
    session.commit()
    escalation.cancel_pending_ladder(session, alert, f"acknowledged ({kind})")
    who = member.display_name if member else None
    add_event(
        session,
        household,
        "alert_acknowledged",
        device=device,
        alert=alert,
        who=who or "A family member",
        ack_kind=kind,
    )
    escalation.enqueue(
        session,
        household,
        "ack_info",
        alert=alert,
        scope=f"a{alert.id}r{alert.rearm_count}:ack",
        ctx=escalation.StepContext(who=who, ack_kind=kind),
        exclude_member_id=member.id if member else None,
    )
    if kind == "false_alarm":
        record_feedback(session, alert, "false_alarm", None)
    if via == "app":
        bus.send(device.serial, kind, alert.id, by=who or "")
    publish_alert(household, alert)
    return alert


def record_feedback(session: Session, alert: Alert, label: str, note: str | None) -> Feedback:
    """Store the labelled outcome plus the surrounding trace for threshold tuning."""
    assert alert.id is not None
    since = alert.opened_at - timedelta(minutes=30)
    rows = session.exec(
        select(Telemetry)
        .where(Telemetry.device_id == alert.device_id, col(Telemetry.ts) >= since)
        .order_by(col(Telemetry.ts))
        .limit(400)
    ).all()
    trace = [
        {
            "t": r.t,
            "surface_c": r.surface_c,
            "ambient_c": r.ambient_c,
            "presence": r.presence,
            "state": r.state,
        }
        for r in rows
    ]
    fb = session.exec(select(Feedback).where(Feedback.alert_id == alert.id)).first()
    if fb is None:
        fb = Feedback(alert_id=alert.id, household_id=alert.household_id, label=label)
    fb.label = label
    fb.note = note
    fb.trace = trace
    fb.detector_version = detection.VERSION
    session.add(fb)
    session.commit()
    session.refresh(fb)
    household = session.get(Household, alert.household_id)
    if household is not None:
        add_event(session, household, "feedback", alert=alert, label=label, dedupe_key=None)
    return fb


# ------------------------------------------------------------------- status
def apply_status(session: Session, device: Device, status: dict[str, Any]) -> None:
    household = _household(session, device)
    today = utcnow().date().isoformat()
    for key in ("power", "connectivity", "battery_pct"):
        if key in status and status[key] is not None:
            setattr(device, key, status[key])
    if status.get("fw"):
        device.firmware_version = str(status["fw"])
    session.add(device)
    session.commit()
    if status.get("online") is False:
        device.last_seen_at = utcnow() - timedelta(days=1)  # LWT: let the watchdog handle it now
        session.add(device)
        session.commit()
        escalation.run_watchdog(session)
        return
    if status.get("unplugged") and add_event(
        session,
        household,
        "device_unplugged",
        device=device,
        severity="attention",
        dedupe_key=f"unplug:{today}",
    ):
        escalation.enqueue(session, household, "unplugged", scope=f"d{device.id}:unplug:{today}")
    pct = status.get("battery_pct")
    if (
        isinstance(pct, int)
        and pct < 15
        and add_event(
            session,
            household,
            "battery_low",
            device=device,
            severity="attention",
            dedupe_key=f"battery:{today}",
        )
    ):
        escalation.enqueue(session, household, "battery", scope=f"d{device.id}:battery:{today}")
