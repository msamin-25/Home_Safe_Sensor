from __future__ import annotations

import os
from collections.abc import Iterator
from typing import Any

os.environ.setdefault("STILLHOT_DATABASE_URL", "sqlite://")
os.environ["STILLHOT_START_WORKERS"] = "false"
os.environ["STILLHOT_SEED_DEMO"] = "true"
os.environ["STILLHOT_SIM_AUTOSTART"] = "false"

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.core.security import rate_limiter
from app.db import init_db, make_engine, set_engine
from app.models import Device, Household, Member
from app.services.commands import bus
from app.services.hub import hub
from app.services.notify import get_notifier
from app.sim.engine import engine as sim_engine


@pytest.fixture(autouse=True)
def fresh_state() -> Iterator[None]:
    eng = make_engine("sqlite://")
    set_engine(eng)
    init_db()
    rate_limiter.reset()
    hub.published.clear()
    sim_engine.devices.clear()
    sim_engine.time_scale = 10.0
    bus._pending.clear()
    get_notifier("email").outbox.clear()  # type: ignore[attr-defined]
    get_notifier("sms").sent.clear()  # type: ignore[attr-defined]
    yield
    eng.dispose()


@pytest.fixture
def client() -> Iterator[TestClient]:
    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture
def session(client: TestClient) -> Iterator[Session]:
    from app.db import get_engine

    with Session(get_engine()) as s:
        yield s


@pytest.fixture
def auth(client: TestClient) -> dict[str, str]:
    r = client.post("/api/auth/login", json={"email": "amina@example.com", "password": "stillhot-demo"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def dads(session: Session) -> tuple[Household, Device, list[Member]]:
    hh = session.exec(select(Household).where(Household.name == "Dad's place")).one()
    dev = session.exec(select(Device).where(Device.household_id == hh.id)).one()
    members = list(
        session.exec(
            select(Member).where(Member.household_id == hh.id).order_by(Member.escalation_order)
        ).all()
    )
    return hh, dev, members


def ev(
    seq: int,
    t: int,
    type_: str,
    state: str = "IDLE",
    kind: str = "action",
    queued: bool = False,
    boot: str = "b1",
    **data: Any,
) -> dict[str, Any]:
    return {
        "boot_id": boot,
        "seq": seq,
        "t": t,
        "kind": kind,
        "type": type_,
        "state": state,
        "queued": queued,
        "data": data,
    }
