"""Alert routing: who gets told, how, and when — as idempotent outbox jobs.

The device's detector decides *when* a ladder step fires (ADR 0004). This
module decides *who* (escalation order, quiet hours, plan features) and *how*
(channels), and persists every message as a ``Delivery`` row whose
``dedupe_key`` is unique. That makes enqueueing idempotent (a step can't be
queued twice even if the device repeats itself or the server restarts) and
lets the worker resume after a crash.

Quiet hours policy (ADR 0008):
* ``primary`` step: members in quiet hours are skipped in favour of the next
  person in order; if everyone is in quiet hours, the first person is used.
* ``all`` / ``sms`` / urgent steps: quiet hours are ignored. An unresolved
  hot stove 5 minutes into an alert is worth waking someone for.
* Non-urgent messages (offline, battery, unplugged, sensor check) are
  deferred until the member's quiet hours end.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select

from app.core.config import get_settings
from app.core.logging import get_logger
from app.models import Alert, Delivery, Device, Household, Member, PushSubscription, utcnow
from app.services import text
from app.services.hub import hub
from app.services.notify import Notification, get_notifier
from app.services.serialize import device_out
from app.services.timeline import add_event

log = get_logger("escalation")

LADDER_STEPS = ("primary", "all", "sms")
ALERT_ACTIONS = ["acknowledge", "calling", "false_alarm"]
NON_URGENT_STEPS = ("fault", "offline", "battery", "unplugged")
MAX_ATTEMPTS = 3


# --------------------------------------------------------------- quiet hours
def _parse_hhmm(value: str) -> time:
    h, m = value.split(":")
    return time(int(h), int(m))


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)


def _zone(tz: str) -> ZoneInfo:
    try:
        return ZoneInfo(tz)
    except Exception:
        return ZoneInfo("UTC")


def in_quiet_hours(member: Member, tz: str, now: datetime) -> bool:
    if not member.quiet_start or not member.quiet_end:
        return False
    local = _aware(now).astimezone(_zone(tz)).time()
    start, end = _parse_hhmm(member.quiet_start), _parse_hhmm(member.quiet_end)
    if start == end:
        return False
    if start < end:
        return start <= local < end
    return local >= start or local < end  # wraps midnight


def quiet_hours_end(member: Member, tz: str, now: datetime) -> datetime:
    """UTC instant at which ``member``'s current quiet period ends."""
    if not in_quiet_hours(member, tz, now) or not member.quiet_end:
        return now
    zone = _zone(tz)
    local_now = _aware(now).astimezone(zone)
    end = _parse_hhmm(member.quiet_end)
    candidate = local_now.replace(hour=end.hour, minute=end.minute, second=0, microsecond=0)
    if candidate <= local_now:
        candidate += timedelta(days=1)
    return candidate.astimezone(UTC)


# ---------------------------------------------------------------- recipients
def alert_recipients(session: Session, household_id: int) -> list[Member]:
    rows = session.exec(
        select(Member)
        .where(Member.household_id == household_id, Member.receives_alerts == True)  # noqa: E712
        .where(Member.role != "parent")
        .order_by(col(Member.escalation_order), col(Member.id))
    ).all()
    return list(rows)


def notified_member_ids(session: Session, alert_id: int) -> list[int]:
    rows = session.exec(
        select(Delivery.member_id)
        .where(Delivery.alert_id == alert_id)
        .where(col(Delivery.step).in_((*LADDER_STEPS, "fault_urgent", "lost_contact")))
        .where(col(Delivery.status).in_(("sent", "pending", "sending")))
    ).all()
    seen: list[int] = []
    for mid in rows:
        if mid not in seen:
            seen.append(mid)
    return seen


def select_recipients(
    session: Session,
    household: Household,
    step: str,
    now: datetime,
    alert: Alert | None = None,
    member_ids: list[int] | None = None,
) -> list[Member]:
    assert household.id is not None
    members = alert_recipients(session, household.id)
    if member_ids is not None:
        by_id = {
            m.id: m for m in session.exec(select(Member).where(Member.household_id == household.id)).all()
        }
        return [by_id[i] for i in member_ids if i in by_id]
    if not members:
        return []
    if step == "primary" or step in NON_URGENT_STEPS:
        awake = [m for m in members if not in_quiet_hours(m, household.timezone, now)]
        if step == "primary":
            return [awake[0] if awake else members[0]]
        return [members[0]]
    if step == "sms":
        if household.plan != "alert_plan":
            return []
        return [m for m in members if m.phone]
    if step in ("resolved", "ack_info") and alert is not None and alert.id is not None:
        ids = notified_member_ids(session, alert.id)
        return [m for m in members if m.id in ids]
    return members  # all, fault_urgent, lost_contact, test


def channels_for(session: Session, member: Member, step: str) -> list[str]:
    if step == "sms":
        return ["sms"]
    chans = ["inapp"]
    has_push = session.exec(
        select(PushSubscription.id).where(PushSubscription.member_id == member.id)
    ).first()
    if has_push is not None:
        chans.append("push")
    if member.email and step not in ("ack_info",):
        chans.append("email")
    return chans


# ------------------------------------------------------------------- enqueue
@dataclass
class StepContext:
    hot_s: int | None = None
    absent_s: int | None = None
    by: str | None = None
    who: str | None = None
    ack_kind: str | None = None
    late: bool = False


def _scope(alert: Alert | None, scope: str | None) -> str:
    if scope:
        return scope
    if alert is not None:
        return f"a{alert.id}r{alert.rearm_count}"
    raise ValueError("scope or alert required")


def enqueue(
    session: Session,
    household: Household,
    step: str,
    *,
    alert: Alert | None = None,
    scope: str | None = None,
    ctx: StepContext | None = None,
    member_ids: list[int] | None = None,
    exclude_member_id: int | None = None,
    now: datetime | None = None,
) -> list[Delivery]:
    """Queue ``step`` for the right members on the right channels. Idempotent."""
    now = now or utcnow()
    ctx = ctx or StepContext()
    if alert is not None and step in LADDER_STEPS and alert.status != "open":
        log.info("skip %s for alert %s: status=%s", step, alert.id, alert.status)
        return []
    urgent = step not in NON_URGENT_STEPS and step not in ("test",)
    title, body = text.notify_text(
        step,
        household.parent_label,
        hot_s=ctx.hot_s,
        absent_s=ctx.absent_s,
        by=ctx.by,
        who=ctx.who,
        ack_kind=ctx.ack_kind,
        late=ctx.late,
    )
    created: list[Delivery] = []
    key_scope = _scope(alert, scope)
    for member in select_recipients(session, household, step, now, alert, member_ids):
        if exclude_member_id is not None and member.id == exclude_member_id:
            continue
        due = now if urgent else quiet_hours_end(member, household.timezone, now)
        for channel in channels_for(session, member, step):
            assert household.id is not None and member.id is not None
            d = Delivery(
                alert_id=alert.id if alert else None,
                household_id=household.id,
                member_id=member.id,
                step=step,
                channel=channel,
                urgent=urgent,
                title=title,
                body=body,
                due_at=due,
                late=ctx.late,
                dedupe_key=f"{key_scope}:{step}:{member.id}:{channel}",
            )
            try:
                with session.begin_nested():
                    session.add(d)
                created.append(d)
            except IntegrityError:
                log.debug("already queued: %s", d.dedupe_key)
    session.commit()
    return created


def cancel_pending_ladder(session: Session, alert: Alert, reason: str) -> int:
    rows = session.exec(
        select(Delivery)
        .where(Delivery.alert_id == alert.id, Delivery.status == "pending")
        .where(col(Delivery.step).in_(LADDER_STEPS))
    ).all()
    for d in rows:
        d.status = "cancelled"
        d.status_reason = reason
        session.add(d)
    session.commit()
    return len(rows)


# -------------------------------------------------------------------- worker
def _push_subs(session: Session, member_id: int) -> list[dict[str, Any]]:
    subs = session.exec(select(PushSubscription).where(PushSubscription.member_id == member_id)).all()
    return [{"endpoint": s.endpoint, "p256dh": s.p256dh, "auth": s.auth} for s in subs]


def _claim(session: Session, delivery_id: int) -> bool:
    result = session.execute(
        update(Delivery)
        .where(col(Delivery.id) == delivery_id, col(Delivery.status) == "pending")
        .values(status="sending", attempts=Delivery.attempts + 1)
    )
    session.commit()
    return bool(getattr(result, "rowcount", 0) == 1)


def process_due(session: Session, now: datetime | None = None, limit: int = 100) -> int:
    """Send due deliveries. Safe to run concurrently and after restarts."""
    now = now or utcnow()
    due = session.exec(
        select(Delivery)
        .where(Delivery.status == "pending", col(Delivery.due_at) <= now)
        .order_by(col(Delivery.due_at), col(Delivery.id))
        .limit(limit)
    ).all()
    sent = 0
    for d in due:
        assert d.id is not None
        if not _claim(session, d.id):
            continue  # another worker took it
        session.refresh(d)
        if d.alert_id is not None and d.step in LADDER_STEPS:
            alert = session.get(Alert, d.alert_id)
            if alert is not None and alert.status != "open":
                d.status, d.status_reason = "cancelled", f"alert {alert.status}"
                session.add(d)
                session.commit()
                continue
        member = session.get(Member, d.member_id)
        if member is None:
            d.status, d.status_reason = "skipped", "member removed"
            session.add(d)
            session.commit()
            continue
        n = Notification(
            household_id=d.household_id,
            member_id=d.member_id,
            member_name=member.display_name,
            step=d.step,
            title=d.title,
            body=d.body,
            urgent=d.urgent,
            idempotency_key=d.dedupe_key,
            alert_id=d.alert_id,
            email=member.email,
            phone=member.phone,
            push_subscriptions=_push_subs(session, d.member_id) if d.channel == "push" else [],
            actions=ALERT_ACTIONS if d.step in LADDER_STEPS else [],
        )
        try:
            result = get_notifier(d.channel).send(n)
        except Exception as exc:  # adapter bug or network: retry
            log.exception("adapter %s failed", d.channel)
            result = type("R", (), {"ok": False, "skipped": False, "detail": str(exc)[:200]})()
        if result.ok:
            d.status, d.sent_at, d.status_reason = "sent", utcnow(), result.detail
            sent += 1
        elif result.skipped:
            d.status, d.status_reason = "skipped", result.detail
        elif d.attempts >= MAX_ATTEMPTS:
            d.status, d.status_reason = "failed", result.detail
        else:
            d.status, d.status_reason = "pending", result.detail
            d.due_at = now + timedelta(seconds=10 * 2**d.attempts)
        session.add(d)
        session.commit()
    return sent


def recover_stale(session: Session, now: datetime | None = None, stale_s: int = 60) -> int:
    """Return deliveries stuck in 'sending' (crash mid-send) to the queue.

    Retrying is safe because every adapter forwards the stable idempotency key
    to its provider (Web Push Topic, email Message-ID, SMS idempotency key).
    """
    now = now or utcnow()
    rows = session.exec(
        select(Delivery).where(
            Delivery.status == "sending", col(Delivery.created_at) <= now - timedelta(seconds=stale_s)
        )
    ).all()
    for d in rows:
        d.status, d.status_reason = "pending", "recovered after restart"
        session.add(d)
    session.commit()
    return len(rows)


# ------------------------------------------------------------------ watchdog
def run_watchdog(session: Session, now: datetime | None = None) -> int:
    """Mark silent devices offline; escalate if an alert was open."""
    now = now or utcnow()
    s = get_settings()
    changed = 0
    cutoff = now - timedelta(seconds=s.offline_after_s)
    silent = session.exec(
        select(Device)
        .where(Device.online == True, col(Device.last_seen_at) < cutoff)  # noqa: E712
        .where(col(Device.household_id).is_not(None))
    ).all()
    for dev in silent:
        household = session.get(Household, dev.household_id)
        if household is None:
            continue
        dev.online = False
        dev.offline_since = now
        session.add(dev)
        session.commit()
        changed += 1
        alert = session.exec(
            select(Alert)
            .where(Alert.device_id == dev.id)
            .where(col(Alert.status).in_(("open", "acknowledged")))
        ).first()
        if alert is not None:
            add_event(session, household, "lost_contact", device=dev, severity="attention", alert=alert)
            enqueue(session, household, "lost_contact", alert=alert)
        else:
            add_event(session, household, "device_offline", device=dev)
        assert household.id is not None
        hub.publish(household.id, {"type": "device", "device": device_out(dev)})

    notice_cutoff = now - timedelta(seconds=s.offline_notice_after_s)
    long_offline = session.exec(
        select(Device)
        .where(Device.online == False, col(Device.offline_since) < notice_cutoff)  # noqa: E712
        .where(col(Device.household_id).is_not(None))
    ).all()
    for dev in long_offline:
        household = session.get(Household, dev.household_id)
        if household is None or dev.offline_since is None:
            continue
        created = enqueue(
            session, household, "offline", scope=f"d{dev.id}:off:{int(dev.offline_since.timestamp())}"
        )
        changed += 1 if created else 0
    return changed
