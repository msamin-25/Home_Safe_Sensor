"""Households, members & roles, escalation order, consent, settings, summary."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, status
from sqlmodel import col, select

from app.api.deps import PrincipalDep, SessionDep, household_access, require_manager
from app.models import Consent, Device, Household, Member, PushSubscription
from app.schemas import (
    ConsentIn,
    ConsentOut,
    HouseholdIn,
    HouseholdOut,
    HouseholdPatch,
    MemberIn,
    MemberOut,
    MemberPatch,
    PushSubscriptionIn,
    ReorderIn,
    WeeklySummaryOut,
)
from app.services.detection import status_for
from app.services.summary import weekly_summary
from app.services.timeline import add_event

router = APIRouter(prefix="/api/households", tags=["households"])

_RANK = {"attention": 0, "check": 1, "offline": 2, "cooking": 3, "idle": 4}


def _household_out(session: SessionDep, hh: Household) -> HouseholdOut:
    out = HouseholdOut.model_validate(hh)
    out.consent_recorded = (
        session.exec(select(Consent.id).where(Consent.household_id == hh.id)).first() is not None
    )
    devices = session.exec(select(Device).where(Device.household_id == hh.id)).all()
    pills = [status_for(d.state, d.online)[0] for d in devices]
    out.status = min(pills, key=lambda p: _RANK[p]) if pills else "idle"
    return out


@router.get("", response_model=list[HouseholdOut])
def list_households(session: SessionDep, principal: PrincipalDep) -> list[HouseholdOut]:
    if principal.household_scope is not None:
        hh = session.get(Household, principal.household_scope)
        return [_household_out(session, hh)] if hh else []
    assert principal.user is not None
    rows = session.exec(
        select(Household)
        .join(Member, col(Member.household_id) == col(Household.id))
        .where(Member.user_id == principal.user.id)
        .order_by(col(Household.id))
    ).all()
    return [_household_out(session, h) for h in rows]


@router.post("", response_model=HouseholdOut, status_code=status.HTTP_201_CREATED)
def create_household(body: HouseholdIn, session: SessionDep, principal: PrincipalDep) -> HouseholdOut:
    if principal.user is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Sign in to create a household.")
    hh = Household(**body.model_dump())
    session.add(hh)
    session.commit()
    session.refresh(hh)
    assert hh.id is not None
    session.add(
        Member(
            household_id=hh.id,
            user_id=principal.user.id,
            display_name=principal.user.name,
            role="owner",
            email=principal.user.email,
            escalation_order=0,
        )
    )
    session.commit()
    return _household_out(session, hh)


@router.get("/{household_id}", response_model=HouseholdOut)
def get_household(household_id: int, session: SessionDep, principal: PrincipalDep) -> HouseholdOut:
    hh, _ = household_access(session, principal, household_id)
    return _household_out(session, hh)


@router.patch("/{household_id}", response_model=HouseholdOut)
def update_household(
    household_id: int, body: HouseholdPatch, session: SessionDep, principal: PrincipalDep
) -> HouseholdOut:
    hh, member = household_access(session, principal, household_id)
    require_manager(member)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(hh, k, v)
    session.add(hh)
    session.commit()
    session.refresh(hh)
    return _household_out(session, hh)


# --- members ------------------------------------------------------------
@router.get("/{household_id}/members", response_model=list[MemberOut])
def list_members(household_id: int, session: SessionDep, principal: PrincipalDep) -> list[Member]:
    household_access(session, principal, household_id)
    return list(
        session.exec(
            select(Member)
            .where(Member.household_id == household_id)
            .order_by(col(Member.escalation_order), col(Member.id))
        ).all()
    )


@router.post("/{household_id}/members", response_model=MemberOut, status_code=status.HTTP_201_CREATED)
def add_member(household_id: int, body: MemberIn, session: SessionDep, principal: PrincipalDep) -> Member:
    _, acting = household_access(session, principal, household_id)
    require_manager(acting)
    last = session.exec(
        select(Member.escalation_order)
        .where(Member.household_id == household_id)
        .order_by(col(Member.escalation_order).desc())
    ).first()
    m = Member(household_id=household_id, escalation_order=(last or 0) + 1, **body.model_dump())
    session.add(m)
    session.commit()
    session.refresh(m)
    return m


def _member(session: SessionDep, household_id: int, member_id: int) -> Member:
    m = session.get(Member, member_id)
    if m is None or m.household_id != household_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Member not found.")
    return m


@router.patch("/{household_id}/members/{member_id}", response_model=MemberOut)
def update_member(
    household_id: int, member_id: int, body: MemberPatch, session: SessionDep, principal: PrincipalDep
) -> Member:
    _, acting = household_access(session, principal, household_id)
    m = _member(session, household_id, member_id)
    if acting is not None and acting.id != m.id:
        require_manager(acting)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(m, k, v)
    session.add(m)
    session.commit()
    session.refresh(m)
    return m


@router.delete("/{household_id}/members/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member(household_id: int, member_id: int, session: SessionDep, principal: PrincipalDep) -> None:
    _, acting = household_access(session, principal, household_id)
    require_manager(acting)
    m = _member(session, household_id, member_id)
    if m.role == "owner":
        raise HTTPException(status.HTTP_409_CONFLICT, "The owner can't be removed.")
    for sub in session.exec(select(PushSubscription).where(PushSubscription.member_id == m.id)).all():
        session.delete(sub)
    m.receives_alerts = False
    m.user_id = None
    m.role = "viewer"
    m.display_name = f"{m.display_name} (removed)"
    m.email = None
    m.phone = None
    session.add(m)  # keep the row so past deliveries stay explainable; personal data is cleared
    session.commit()


@router.put("/{household_id}/members/order", response_model=list[MemberOut])
def reorder_members(
    household_id: int, body: ReorderIn, session: SessionDep, principal: PrincipalDep
) -> list[Member]:
    _, acting = household_access(session, principal, household_id)
    require_manager(acting)
    members = {m.id: m for m in session.exec(select(Member).where(Member.household_id == household_id)).all()}
    if set(body.member_ids) - set(members):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unknown member in order.")
    for i, mid in enumerate(body.member_ids):
        members[mid].escalation_order = i
        session.add(members[mid])
    session.commit()
    return list(
        session.exec(
            select(Member)
            .where(Member.household_id == household_id)
            .order_by(col(Member.escalation_order), col(Member.id))
        ).all()
    )


@router.post("/{household_id}/push-subscriptions", status_code=status.HTTP_201_CREATED)
def add_push_subscription(
    household_id: int, body: PushSubscriptionIn, session: SessionDep, principal: PrincipalDep
) -> dict[str, bool]:
    household_access(session, principal, household_id)
    _member(session, household_id, body.member_id)
    existing = session.exec(
        select(PushSubscription).where(PushSubscription.endpoint == body.endpoint)
    ).first()
    if existing is None:
        session.add(PushSubscription(**body.model_dump()))
        session.commit()
    return {"ok": True}


# --- consent & summary ----------------------------------------------------
@router.get("/{household_id}/consent", response_model=ConsentOut | None)
def get_consent(household_id: int, session: SessionDep, principal: PrincipalDep) -> Consent | None:
    household_access(session, principal, household_id)
    return session.exec(select(Consent).where(Consent.household_id == household_id)).first()


@router.post("/{household_id}/consent", response_model=ConsentOut, status_code=status.HTTP_201_CREATED)
def record_consent(
    household_id: int, body: ConsentIn, session: SessionDep, principal: PrincipalDep
) -> Consent:
    hh, acting = household_access(session, principal, household_id)
    c = session.exec(select(Consent).where(Consent.household_id == household_id)).first() or Consent(
        household_id=household_id, parent_name=body.parent_name, method=body.method
    )
    c.parent_name, c.method, c.notes = body.parent_name, body.method, body.notes
    c.recorded_by_member_id = acting.id if acting else None
    session.add(c)
    session.commit()
    session.refresh(c)
    add_event(session, hh, "consent_recorded")
    return c


@router.get("/{household_id}/summary/weekly", response_model=WeeklySummaryOut)
def get_weekly_summary(household_id: int, session: SessionDep, principal: PrincipalDep) -> WeeklySummaryOut:
    hh, _ = household_access(session, principal, household_id)
    return weekly_summary(session, hh)
