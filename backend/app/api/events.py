"""The plain-language event timeline."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query
from sqlmodel import col, select

from app.api.deps import PrincipalDep, SessionDep, household_access
from app.models import Event
from app.schemas import EventOut

router = APIRouter(tags=["events"])


@router.get("/api/households/{household_id}/events", response_model=list[EventOut])
def list_events(
    household_id: int,
    session: SessionDep,
    principal: PrincipalDep,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    before_id: int | None = None,
) -> list[Event]:
    household_access(session, principal, household_id)
    q = select(Event).where(Event.household_id == household_id)
    if before_id is not None:
        q = q.where(col(Event.id) < before_id)
    return list(session.exec(q.order_by(col(Event.id).desc()).limit(limit)).all())
