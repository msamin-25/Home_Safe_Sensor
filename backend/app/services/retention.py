"""Minimal data retention: raw telemetry 7 days, events ~13 months, sandboxes 2 h."""

from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import Delete, delete
from sqlmodel import Session, col, select

from app.core.config import get_settings
from app.models import (
    Alert,
    Consent,
    Delivery,
    Device,
    Event,
    Feedback,
    Household,
    IngestedEvent,
    Member,
    PushSubscription,
    Telemetry,
    utcnow,
)


def purge(session: Session, now: datetime | None = None) -> dict[str, int]:
    s = get_settings()
    now = now or utcnow()
    counts: dict[str, int] = {}
    tel_cut = now - timedelta(days=s.telemetry_retention_days)
    counts["telemetry"] = _delete(session, delete(Telemetry).where(col(Telemetry.ts) < tel_cut))
    counts["ingested"] = _delete(session, delete(IngestedEvent).where(col(IngestedEvent.ts) < tel_cut))
    ev_cut = now - timedelta(days=s.event_retention_days)
    counts["events"] = _delete(session, delete(Event).where(col(Event.ts) < ev_cut))
    sandbox_cut = now - timedelta(minutes=s.sim_session_ttl_minutes)
    expired = session.exec(
        select(Household).where(Household.sandbox == True, col(Household.created_at) < sandbox_cut)  # noqa: E712
    ).all()
    for hh in expired:
        assert hh.id is not None
        delete_household(session, hh.id)
    counts["sandboxes"] = len(expired)
    session.commit()
    return counts


def _delete(session: Session, stmt: Delete) -> int:
    result = session.execute(stmt)
    return int(getattr(result, "rowcount", 0) or 0)


def delete_household(session: Session, household_id: int) -> None:
    """Hard-delete a household and everything that belongs to it."""
    device_ids = list(session.exec(select(Device.id).where(Device.household_id == household_id)).all())
    member_ids = list(session.exec(select(Member.id).where(Member.household_id == household_id)).all())
    alert_ids = list(session.exec(select(Alert.id).where(Alert.household_id == household_id)).all())
    session.execute(delete(Delivery).where(col(Delivery.household_id) == household_id))
    session.execute(delete(Feedback).where(col(Feedback.household_id) == household_id))
    session.execute(delete(Event).where(col(Event.household_id) == household_id))
    if alert_ids:
        session.execute(delete(Alert).where(col(Alert.id).in_(alert_ids)))
    if device_ids:
        session.execute(delete(Telemetry).where(col(Telemetry.device_id).in_(device_ids)))
        session.execute(delete(IngestedEvent).where(col(IngestedEvent.device_id).in_(device_ids)))
        session.execute(delete(Device).where(col(Device.id).in_(device_ids)))
    if member_ids:
        session.execute(delete(PushSubscription).where(col(PushSubscription.member_id).in_(member_ids)))
    session.execute(delete(Consent).where(col(Consent.household_id) == household_id))
    session.execute(delete(Member).where(col(Member.household_id) == household_id))
    session.execute(delete(Household).where(col(Household.id) == household_id))
    session.commit()
