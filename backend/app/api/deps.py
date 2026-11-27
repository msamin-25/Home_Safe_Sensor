"""Auth and household-scoped authorization, applied to every query."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request, status
from sqlmodel import Session, col, select

from app.core.config import get_settings
from app.core.security import decode_access_token, rate_limiter
from app.db import get_session
from app.models import Household, Member, User

SessionDep = Annotated[Session, Depends(get_session)]


@dataclass
class Principal:
    user: User | None
    household_scope: int | None  # simulator sandbox tokens are bound to one household


def principal_from_token(session: Session, token: str | None) -> Principal | None:
    if not token:
        return None
    claims = decode_access_token(token)
    if claims is None:
        return None
    user = None
    if "sub" in claims:
        user = session.get(User, int(claims["sub"]))
        if user is None:
            return None
    scope = claims.get("hh")
    if user is None and scope is None:
        return None
    return Principal(user=user, household_scope=int(scope) if scope is not None else None)


def get_principal(session: SessionDep, authorization: Annotated[str | None, Header()] = None) -> Principal:
    token = None
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
    principal = principal_from_token(session, token)
    if principal is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "Please sign in.", headers={"WWW-Authenticate": "Bearer"}
        )
    return principal


PrincipalDep = Annotated[Principal, Depends(get_principal)]


def household_access(
    session: Session, principal: Principal, household_id: int
) -> tuple[Household, Member | None]:
    """Return the household and the acting member, or 404 (never leak existence)."""
    household = session.get(Household, household_id)
    if household is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Household not found.")
    if principal.household_scope is not None:
        if principal.household_scope != household_id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Household not found.")
        acting = session.exec(
            select(Member)
            .where(Member.household_id == household_id, Member.role != "parent")
            .order_by(col(Member.escalation_order))
        ).first()
        return household, acting
    assert principal.user is not None
    member = session.exec(
        select(Member).where(Member.household_id == household_id, Member.user_id == principal.user.id)
    ).first()
    if member is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Household not found.")
    return household, member


def require_manager(member: Member | None) -> None:
    if member is not None and member.role not in ("owner", "caregiver"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only caregivers can change this.")


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def limit(request: Request, bucket: str, per_minute: int) -> None:
    if not rate_limiter.allow(f"{bucket}:{client_ip(request)}", per_minute):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many requests. Please wait a minute.")


def login_limit(request: Request) -> None:
    limit(request, "login", get_settings().login_rate_limit_per_minute)
