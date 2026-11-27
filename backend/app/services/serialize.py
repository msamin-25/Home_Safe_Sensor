"""Model → JSON-ready dict helpers shared by REST and WebSocket."""

from __future__ import annotations

from typing import Any

from app.models import Alert, Device, Event, Household
from app.schemas import AlertOut, DeviceOut, EventOut
from app.services.detection import status_for
from app.services.text import possessive


def device_out(d: Device) -> dict[str, Any]:
    pill, label = status_for(d.state, d.online)
    out = DeviceOut.model_validate(d)
    out.status = pill
    out.status_label = label
    return out.model_dump(mode="json")


def event_out(e: Event) -> dict[str, Any]:
    return EventOut.model_validate(e).model_dump(mode="json")


def alert_headline(a: Alert, household: Household | None) -> str:
    who = possessive(household.parent_label) if household else "The"
    if a.status == "resolved":
        return f"{who} stove alert is resolved"
    if a.status == "acknowledged":
        return f"{who} stove is still hot (acknowledged)"
    return f"{who} stove is still hot and no one's in the kitchen"


def alert_out(a: Alert, household: Household | None = None) -> dict[str, Any]:
    out = AlertOut.model_validate(a)
    out.headline = alert_headline(a, household)
    return out.model_dump(mode="json")
