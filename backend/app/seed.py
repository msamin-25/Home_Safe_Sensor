"""Demo data for local development. All people and places are fictional.

Demo sign-in (dev only): amina@example.com / stillhot-demo
"""

from __future__ import annotations

from typing import Any

from sqlmodel import Session, select

from app.core.security import hash_password, hash_secret, new_device_token
from app.models import Consent, Device, Household, Member, User
from app.services.detection import VERSION

DEMO_EMAIL = "amina@example.com"
DEMO_PASSWORD = "stillhot-demo"  # noqa: S105 - documented dev-only demo credential

# household name, parent label, parent name, plan, connectivity, playlist for `make sim`
DEMO_HOUSEHOLDS: list[dict[str, Any]] = [
    {
        "name": "Dad's place",
        "parent_label": "Dad",
        "parent_name": "Yusuf",
        "plan": "basic",
        "connectivity": "wifi",
        "device": "Kitchen",
        "playlist": [
            "01-normal-cooking",
            "04-walked-away-and-left",
            "09-pir-dropout",
            "07-stove-cooling-naturally",
        ],
        "members": [
            {
                "display_name": "Amina",
                "relationship": "daughter",
                "role": "owner",
                "email": DEMO_EMAIL,
                "quiet_start": None,
                "quiet_end": None,
                "user": True,
            },
            {
                "display_name": "Omar",
                "relationship": "son",
                "role": "caregiver",
                "email": "omar@example.com",
                "phone": "+1-555-0100",
                "quiet_start": "23:00",
                "quiet_end": "07:00",
            },
            {
                "display_name": "Lena",
                "relationship": "neighbour",
                "role": "viewer",
                "phone": "+1-555-0101",
                "quiet_start": "22:00",
                "quiet_end": "08:00",
            },
        ],
    },
    {
        "name": "Aunt Grace's apartment",
        "parent_label": "Aunt Grace",
        "parent_name": "Grace",
        "plan": "alert_plan",
        "connectivity": "lte-m",
        "device": "Kitchen",
        "playlist": ["02-simmer-while-present", "12-overnight-warmer", "06-boiled-pot-removed"],
        "members": [
            {
                "display_name": "Amina",
                "relationship": "niece",
                "role": "caregiver",
                "email": DEMO_EMAIL,
                "user": True,
            },
            {
                "display_name": "Ruth",
                "relationship": "daughter",
                "role": "owner",
                "email": "ruth@example.com",
                "phone": "+1-555-0102",
            },
        ],
    },
    {
        "name": "Daniel's condo",
        "parent_label": "You",
        "parent_name": "Daniel",
        "plan": "basic",
        "connectivity": "wifi",
        "device": "Condo kitchen",
        "playlist": ["15-fast-heating-oil", "03-walked-away-back-4min", "14-two-burners"],
        "members": [
            {
                "display_name": "Daniel",
                "relationship": "self",
                "role": "owner",
                "email": "daniel@example.com",
            },
            {
                "display_name": "Amina",
                "relationship": "friend (demo viewer)",
                "role": "viewer",
                "email": DEMO_EMAIL,
                "user": True,
            },
        ],
    },
]


def seed(session: Session) -> bool:
    """Create demo data once. Returns True if anything was created."""
    if session.exec(select(User).where(User.email == DEMO_EMAIL)).first() is not None:
        return False
    user = User(email=DEMO_EMAIL, name="Amina", password_hash=hash_password(DEMO_PASSWORD))
    session.add(user)
    session.commit()
    session.refresh(user)
    for i, spec in enumerate(DEMO_HOUSEHOLDS):
        hh = Household(
            name=str(spec["name"]),
            parent_label=str(spec["parent_label"]),
            parent_name=str(spec["parent_name"]),
            plan=str(spec["plan"]),
        )
        session.add(hh)
        session.commit()
        session.refresh(hh)
        assert hh.id is not None
        for order, m in enumerate(spec["members"]):
            data = dict(m)
            is_user = data.pop("user", False)
            session.add(
                Member(
                    household_id=hh.id, user_id=user.id if is_user else None, escalation_order=order, **data
                )
            )
        session.add(
            Device(
                serial=f"demo-{i + 1:04d}",
                household_id=hh.id,
                name=str(spec["device"]),
                token_hash=hash_secret(new_device_token()),
                simulated=True,
                connectivity=str(spec["connectivity"]),
                firmware_version=f"sim-{VERSION}",
                mount_height_cm=65,
                mount_angle_deg=10,
            )
        )
        if spec["parent_label"] != "You":
            session.add(
                Consent(
                    household_id=hh.id,
                    parent_name=str(spec["parent_name"]),
                    method="in_person",
                    notes="Explained in person: what it senses, who gets alerts, how to unplug it.",
                )
            )
        session.commit()
    return True


def demo_playlists(session: Session) -> list[tuple[Device, list[str]]]:
    out: list[tuple[Device, list[str]]] = []
    for i, spec in enumerate(DEMO_HOUSEHOLDS):
        dev = session.exec(select(Device).where(Device.serial == f"demo-{i + 1:04d}")).first()
        if dev is not None:
            out.append((dev, list(spec["playlist"])))
    return out
