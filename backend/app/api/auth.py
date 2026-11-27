"""Sign-in. Demo credentials are seeded in dev only (see README)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import select

from app.api.deps import PrincipalDep, SessionDep, login_limit
from app.core.security import create_access_token, verify_password
from app.models import User
from app.schemas import LoginIn, TokenOut, UserOut

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login", response_model=TokenOut, dependencies=[Depends(login_limit)])
def login(body: LoginIn, session: SessionDep) -> TokenOut:
    user = session.exec(select(User).where(User.email == body.email.strip().lower())).first()
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "That email and password don't match.")
    assert user.id is not None
    return TokenOut(access_token=create_access_token(user.id))


@router.get("/me", response_model=UserOut)
def me(principal: PrincipalDep) -> UserOut:
    if principal.user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Simulator sessions have no user account.")
    return UserOut.model_validate(principal.user)
