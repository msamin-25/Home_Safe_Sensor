"""Database models (SQLModel / SQLAlchemy 2.0).

Timestamps are timezone-aware UTC (SQLModel stores them as UTC and returns
aware values on every backend, including SQLite). The API serializes them with ``Z``.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import JSON, Column, UniqueConstraint
from sqlmodel import Field, SQLModel


def utcnow() -> datetime:
    return datetime.now(UTC)


class User(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    email: str = Field(index=True, unique=True)
    name: str
    password_hash: str
    created_at: datetime = Field(default_factory=utcnow)


class Household(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    # How caregivers refer to the person living there, e.g. "Dad". Used in copy.
    parent_label: str = "Dad"
    parent_name: str = ""
    timezone: str = "America/Toronto"
    plan: str = "basic"  # basic | alert_plan
    weekly_summary_day: int = 0  # 0 = Monday
    sandbox: bool = False  # simulator sandbox households are deleted after a TTL
    created_at: datetime = Field(default_factory=utcnow)


class Member(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    household_id: int = Field(foreign_key="household.id", index=True)
    user_id: int | None = Field(default=None, foreign_key="user.id", index=True)
    display_name: str
    role: str = "caregiver"  # owner | caregiver | viewer | parent
    relationship: str = ""  # e.g. "daughter", "neighbour"
    email: str | None = None
    phone: str | None = None
    escalation_order: int = 0
    receives_alerts: bool = True
    quiet_start: str | None = None  # "22:00" household-local
    quiet_end: str | None = None  # "07:00"
    weekly_summary: bool = True
    created_at: datetime = Field(default_factory=utcnow)


class Device(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    serial: str = Field(index=True, unique=True)
    household_id: int | None = Field(default=None, foreign_key="household.id", index=True)
    name: str = "Kitchen"
    token_hash: str = Field(index=True)
    claim_hash: str | None = Field(default=None, index=True)
    claimed_at: datetime | None = None
    connectivity: str = "wifi"  # wifi | lte-m
    power: str = "usb"  # usb | battery
    firmware_version: str = "sim"
    simulated: bool = False
    state: str = "IDLE"
    surface_c: float | None = None
    ambient_c: float | None = None
    battery_pct: int | None = None
    mount_height_cm: int | None = None
    mount_angle_deg: int | None = None
    online: bool = False
    last_seen_at: datetime | None = None
    offline_since: datetime | None = None
    # Device-clock second at which the current cooking session became hot.
    cooking_since_t: int | None = None
    # Last seen firmware boot. A new boot mid-alert closes the stale alert.
    boot_id: str | None = None
    cooking_attended: bool = True
    absent_s: int | None = None
    created_at: datetime = Field(default_factory=utcnow)


class IngestedEvent(SQLModel, table=True):
    """Idempotency ledger for device events (MQTT QoS 1 may redeliver)."""

    __table_args__ = (UniqueConstraint("device_id", "boot_id", "seq", name="uq_ingested_event"),)

    id: int | None = Field(default=None, primary_key=True)
    device_id: int = Field(foreign_key="device.id", index=True)
    boot_id: str
    seq: int
    ts: datetime = Field(default_factory=utcnow, index=True)


class Telemetry(SQLModel, table=True):
    """Raw samples. Kept for ``telemetry_retention_days`` (7) only."""

    id: int | None = Field(default=None, primary_key=True)
    device_id: int = Field(foreign_key="device.id", index=True)
    ts: datetime = Field(default_factory=utcnow, index=True)
    t: int
    surface_c: float | None = None
    ambient_c: float | None = None
    presence: bool = False
    state: str


class Event(SQLModel, table=True):
    """Timeline entries in plain language. Cooking *events*, not tracking."""

    __table_args__ = (UniqueConstraint("device_id", "dedupe_key", name="uq_event_device_dedupe"),)

    id: int | None = Field(default=None, primary_key=True)
    household_id: int = Field(foreign_key="household.id", index=True)
    device_id: int | None = Field(default=None, foreign_key="device.id", index=True)
    alert_id: int | None = Field(default=None, foreign_key="alert.id")
    ts: datetime = Field(default_factory=utcnow, index=True)
    kind: str
    severity: str = "info"  # info | attention | resolved
    text: str
    data: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    dedupe_key: str | None = None


class Alert(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    household_id: int = Field(foreign_key="household.id", index=True)
    device_id: int = Field(foreign_key="device.id", index=True)
    status: str = "open"  # open | acknowledged | resolved
    opened_at: datetime = Field(default_factory=utcnow)
    opened_t: int = 0
    hot_since_t: int | None = None
    highest_step: str = "local"  # local | primary | all | sms
    acknowledged_at: datetime | None = None
    acknowledged_by_member_id: int | None = Field(default=None, foreign_key="member.id")
    ack_kind: str | None = None
    resolved_at: datetime | None = None
    resolved_by: str | None = None  # presence | button | cooling | sensor_fault
    rearm_count: int = 0


class Delivery(SQLModel, table=True):
    """Outbox job. ``dedupe_key`` is unique, so a step can never be queued twice."""

    id: int | None = Field(default=None, primary_key=True)
    alert_id: int | None = Field(default=None, foreign_key="alert.id", index=True)
    household_id: int = Field(foreign_key="household.id", index=True)
    member_id: int = Field(foreign_key="member.id", index=True)
    # primary | all | sms | resolved | fault | fault_urgent | lost_contact | offline | ack_info | test | ...
    step: str
    channel: str  # inapp | push | email | sms
    urgent: bool = True
    title: str
    body: str
    status: str = "pending"  # pending | sending | sent | failed | cancelled | skipped
    status_reason: str | None = None
    due_at: datetime = Field(default_factory=utcnow, index=True)
    sent_at: datetime | None = None
    attempts: int = 0
    late: bool = False  # the device queued this while offline
    dedupe_key: str = Field(unique=True, index=True)
    created_at: datetime = Field(default_factory=utcnow)


class Feedback(SQLModel, table=True):
    """Labelled outcome of an alert, kept for threshold tuning (the data advantage)."""

    id: int | None = Field(default=None, primary_key=True)
    alert_id: int = Field(foreign_key="alert.id", index=True, unique=True)
    household_id: int = Field(foreign_key="household.id", index=True)
    label: str  # false_alarm | real
    note: str | None = None
    stove_type: str | None = None
    trace: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON))
    detector_version: str = ""
    created_at: datetime = Field(default_factory=utcnow)


class Consent(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    household_id: int = Field(foreign_key="household.id", index=True, unique=True)
    parent_name: str
    method: str  # in_person | phone | video
    recorded_by_member_id: int | None = Field(default=None, foreign_key="member.id")
    consented_at: datetime = Field(default_factory=utcnow)
    notes: str | None = None


class PushSubscription(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    member_id: int = Field(foreign_key="member.id", index=True)
    endpoint: str = Field(unique=True)
    p256dh: str
    auth: str
    created_at: datetime = Field(default_factory=utcnow)
