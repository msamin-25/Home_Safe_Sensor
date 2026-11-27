"""Alerts: list, one-tap acknowledge, false-alarm feedback, delivery log."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Query, status
from sqlmodel import col, select

from app.api.deps import PrincipalDep, SessionDep, household_access
from app.models import Alert, Delivery, Household, Member
from app.schemas import AckIn, AlertOut, DeliveryOut, FeedbackIn, FeedbackOut
from app.services import escalation, ingest
from app.services.serialize import alert_out

router = APIRouter(tags=["alerts"])


def _alert(
    session: SessionDep, principal: PrincipalDep, alert_id: int
) -> tuple[Alert, Household, Member | None]:
    alert = session.get(Alert, alert_id)
    if alert is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Alert not found.")
    hh, member = household_access(session, principal, alert.household_id)
    return alert, hh, member


@router.get("/api/households/{household_id}/alerts", response_model=list[AlertOut])
def list_alerts(
    household_id: int,
    session: SessionDep,
    principal: PrincipalDep,
    status_: Annotated[str | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> list[dict[str, Any]]:
    hh, _ = household_access(session, principal, household_id)
    q = select(Alert).where(Alert.household_id == household_id)
    if status_ == "active":
        q = q.where(col(Alert.status).in_(("open", "acknowledged")))
    elif status_:
        q = q.where(Alert.status == status_)
    return [alert_out(a, hh) for a in session.exec(q.order_by(col(Alert.id).desc()).limit(limit)).all()]


@router.get("/api/alerts/{alert_id}", response_model=AlertOut)
def get_alert(alert_id: int, session: SessionDep, principal: PrincipalDep) -> dict[str, Any]:
    alert, hh, _ = _alert(session, principal, alert_id)
    return alert_out(alert, hh)


@router.post("/api/alerts/{alert_id}/acknowledge", response_model=AlertOut)
def acknowledge(alert_id: int, body: AckIn, session: SessionDep, principal: PrincipalDep) -> dict[str, Any]:
    alert, hh, member = _alert(session, principal, alert_id)
    if body.member_id is not None and principal.household_scope is not None:
        chosen = session.get(Member, body.member_id)
        if chosen is not None and chosen.household_id == hh.id:
            member = chosen
    try:
        ingest.acknowledge(session, alert, body.kind, member)
    except ingest.IngestError as exc:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "This alert is already resolved. No action needed."
        ) from exc
    escalation.process_due(session)
    session.refresh(alert)
    return alert_out(alert, hh)


@router.post("/api/alerts/{alert_id}/feedback", response_model=FeedbackOut)
def feedback(alert_id: int, body: FeedbackIn, session: SessionDep, principal: PrincipalDep) -> Any:
    alert, _, member = _alert(session, principal, alert_id)
    if body.label == "false_alarm" and alert.status == "open":
        ingest.acknowledge(session, alert, "false_alarm", member)
    return ingest.record_feedback(session, alert, body.label, body.note)


@router.get("/api/households/{household_id}/deliveries", response_model=list[DeliveryOut])
def list_deliveries(
    household_id: int,
    session: SessionDep,
    principal: PrincipalDep,
    alert_id: int | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> list[Delivery]:
    household_access(session, principal, household_id)
    q = select(Delivery).where(Delivery.household_id == household_id)
    if alert_id is not None:
        q = q.where(Delivery.alert_id == alert_id)
    return list(session.exec(q.order_by(col(Delivery.id).desc()).limit(limit)).all())
