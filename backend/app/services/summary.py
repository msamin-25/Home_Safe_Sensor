"""Weekly "peace of mind" summary, built from timeline events only."""

from __future__ import annotations

from datetime import datetime, timedelta

from sqlmodel import Session, col, select

from app.models import Event, Household, utcnow
from app.schemas import WeeklySummaryOut
from app.services.text import possessive


def _s(n: int) -> str:
    return "" if n == 1 else "s"


def weekly_summary(session: Session, household: Household, now: datetime | None = None) -> WeeklySummaryOut:
    assert household.id is not None
    end = now or utcnow()
    start = end - timedelta(days=7)
    events = session.exec(
        select(Event).where(Event.household_id == household.id, col(Event.ts) >= start, col(Event.ts) <= end)
    ).all()
    cooking = [e for e in events if e.kind == "cooking_started"]
    attended = [e for e in cooking if e.data.get("attended")]
    chimes = [e for e in events if e.kind == "alert_local"]
    family_alert_ids = {e.alert_id for e in events if e.kind == "alert_family"}
    resolved_by: dict[str, int] = {}
    for e in events:
        if e.kind == "alert_resolved":
            key = str(e.data.get("by", "other"))
            resolved_by[key] = resolved_by.get(key, 0) + 1
    false_alarms = sum(1 for e in events if e.kind == "feedback" and e.data.get("label") == "false_alarm")
    offline = sum(1 for e in events if e.kind == "device_offline")

    p = possessive(household.parent_label)
    if not family_alert_ids and not chimes:
        headline = f"A calm week in {p} kitchen"
    elif not family_alert_ids:
        headline = (
            f"A calm week in {p} kitchen, with {len(chimes)} gentle reminder{'s' if len(chimes) != 1 else ''}"
        )
    else:
        n = len(family_alert_ids)
        headline = f"{n} time{'s' if n != 1 else ''} this week, StillHot asked the family to check in"
    lines = [
        f"{len(cooking)} cooking session{'s' if len(cooking) != 1 else ''}, "
        f"{len(attended)} with someone in the kitchen when the stove got hot.",
    ]
    if chimes:
        by_parent = resolved_by.get("presence", 0) + resolved_by.get("button", 0)
        lines.append(f"{len(chimes)} reminder chime{_s(len(chimes))}; {by_parent} resolved in the kitchen.")
    if resolved_by.get("cooling"):
        lines.append(
            f"{resolved_by['cooling']} alert{_s(resolved_by['cooling'])} closed because the stove "
            "cooled down."
        )
    if false_alarms:
        lines.append(f"{false_alarms} marked as a false alarm. Thank you, that feedback helps tune StillHot.")
    if offline:
        lines.append(f"The device went offline {offline} time{'s' if offline != 1 else ''}.")
    lines.append("StillHot shows cooking events, never minute-by-minute activity.")
    return WeeklySummaryOut(
        household_id=household.id,
        period_start=start,
        period_end=end,
        cooking_sessions=len(cooking),
        attended_sessions=len(attended),
        chimes=len(chimes),
        family_alerts=len(family_alert_ids),
        resolved_by=resolved_by,
        false_alarms=false_alarms,
        device_offline_events=offline,
        headline=headline,
        body="\n".join(lines),
    )
