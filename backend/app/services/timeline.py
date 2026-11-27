"""Timeline writer: one plain-language Event row per meaningful moment."""

from __future__ import annotations

from typing import Any

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session

from app.models import Alert, Device, Event, Household, utcnow
from app.services.hub import hub
from app.services.serialize import event_out
from app.services.text import timeline_text


def add_event(
    session: Session,
    household: Household,
    kind: str,
    *,
    device: Device | None = None,
    alert: Alert | None = None,
    severity: str = "info",
    dedupe_key: str | None = None,
    **kw: Any,
) -> Event | None:
    """Insert and broadcast an event. Returns None if ``dedupe_key`` already exists."""
    assert household.id is not None
    now = utcnow()
    ev = Event(
        household_id=household.id,
        device_id=device.id if device else None,
        alert_id=alert.id if alert else None,
        ts=now,
        kind=kind,
        severity=severity,
        text=timeline_text(kind, household.parent_label, now, household.timezone, **kw),
        data={k: v for k, v in kw.items() if isinstance(v, str | int | float | bool) or v is None},
        dedupe_key=dedupe_key,
    )
    try:
        with session.begin_nested():
            session.add(ev)
    except IntegrityError:
        return None
    session.commit()
    session.refresh(ev)
    hub.publish(household.id, {"type": "event", "event": event_out(ev)})
    return ev
