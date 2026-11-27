"""Pydantic v2 request/response schemas (the public API contract)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer


def _iso_utc(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


UtcDatetime = Annotated[datetime, PlainSerializer(_iso_utc, return_type=str)]

State = Literal[
    "IDLE",
    "HEATING",
    "COOKING_ATTENDED",
    "UNATTENDED_HOT",
    "LOCAL_ALERT",
    "FAMILY_ALERT",
    "ACKNOWLEDGED",
    "COOLING",
    "SENSOR_FAULT",
    "OFFLINE",
]
StatusPill = Literal["idle", "cooking", "attention", "offline", "check"]
AckKind = Literal["acknowledge", "calling", "false_alarm"]
Role = Literal["owner", "caregiver", "viewer", "parent"]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- auth ---------------------------------------------------------------
class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=1, max_length=200)


class TokenOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105 - OAuth token type, not a secret


class UserOut(ORM):
    id: int
    email: str
    name: str


# --- households & members -------------------------------------------------
class HouseholdIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    parent_label: str = Field(default="Dad", min_length=1, max_length=40)
    parent_name: str = Field(default="", max_length=80)
    timezone: str = "America/Toronto"


class HouseholdPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    parent_label: str | None = Field(default=None, min_length=1, max_length=40)
    parent_name: str | None = Field(default=None, max_length=80)
    timezone: str | None = None
    plan: Literal["basic", "alert_plan"] | None = None
    weekly_summary_day: int | None = Field(default=None, ge=0, le=6)


class HouseholdOut(ORM):
    id: int
    name: str
    parent_label: str
    parent_name: str
    timezone: str
    plan: str
    weekly_summary_day: int
    sandbox: bool
    consent_recorded: bool = False
    status: StatusPill = "idle"


class MemberIn(BaseModel):
    display_name: str = Field(min_length=1, max_length=80)
    role: Role = "caregiver"
    relationship: str = Field(default="", max_length=40)
    email: str | None = Field(default=None, max_length=200)
    phone: str | None = Field(default=None, max_length=40)
    receives_alerts: bool = True
    quiet_start: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    quiet_end: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    weekly_summary: bool = True


class MemberPatch(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=80)
    role: Role | None = None
    relationship: str | None = Field(default=None, max_length=40)
    email: str | None = Field(default=None, max_length=200)
    phone: str | None = Field(default=None, max_length=40)
    receives_alerts: bool | None = None
    quiet_start: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    quiet_end: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    weekly_summary: bool | None = None


class MemberOut(ORM):
    id: int
    household_id: int
    user_id: int | None
    display_name: str
    role: str
    relationship: str
    email: str | None
    phone: str | None
    escalation_order: int
    receives_alerts: bool
    quiet_start: str | None
    quiet_end: str | None
    weekly_summary: bool


class ReorderIn(BaseModel):
    member_ids: list[int] = Field(min_length=1)


class ConsentIn(BaseModel):
    parent_name: str = Field(min_length=1, max_length=80)
    method: Literal["in_person", "phone", "video"]
    notes: str | None = Field(default=None, max_length=500)
    confirm_explained: Literal[True] = Field(
        description="The parent was told: what StillHot senses, who gets alerts, and how to unplug it."
    )


class ConsentOut(ORM):
    id: int
    household_id: int
    parent_name: str
    method: str
    consented_at: UtcDatetime
    notes: str | None


# --- devices --------------------------------------------------------------
class DeviceOut(ORM):
    id: int
    serial: str
    household_id: int | None
    name: str
    connectivity: str
    power: str
    firmware_version: str
    simulated: bool
    state: str
    status: StatusPill = "idle"
    status_label: str = "Idle"
    surface_c: float | None
    ambient_c: float | None
    battery_pct: int | None
    online: bool
    last_seen_at: UtcDatetime | None
    mount_height_cm: int | None
    mount_angle_deg: int | None


class ClaimIn(BaseModel):
    claim_code: str = Field(min_length=8, max_length=12)
    household_id: int
    name: str = Field(default="Kitchen", min_length=1, max_length=60)


class TestAlertOut(BaseModel):
    queued: int
    recipients: list[int]
    recipient_names: list[str]


class DevicePatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=60)
    mount_height_cm: int | None = Field(default=None, ge=30, le=120)
    mount_angle_deg: int | None = Field(default=None, ge=0, le=45)


class TelemetryIn(BaseModel):
    """HTTPS ingest fallback; same shape as the MQTT telemetry payload."""

    seq: int = Field(ge=0)
    t: int = Field(ge=0)
    surface_c: float | None
    ambient_c: float | None
    presence: bool
    button: bool = False
    state: State
    absent_s: int | None = None
    slope: float | None = None
    battery_pct: int | None = Field(default=None, ge=0, le=100)


class DeviceEventIn(BaseModel):
    boot_id: str = Field(min_length=1, max_length=64)
    seq: int = Field(ge=0)
    t: int = Field(ge=0)
    kind: Literal["event", "action"]
    type: str = Field(max_length=40)
    state: State
    queued: bool = False
    data: dict[str, Any] = Field(default_factory=dict)


class IngestIn(BaseModel):
    telemetry: TelemetryIn | None = None
    events: list[DeviceEventIn] = Field(default_factory=list, max_length=200)
    status: dict[str, Any] | None = None


class IngestOut(BaseModel):
    accepted_events: int
    commands: list[dict[str, Any]]


# --- events, alerts, deliveries ------------------------------------------
class EventOut(ORM):
    id: int
    household_id: int
    device_id: int | None
    alert_id: int | None
    ts: UtcDatetime
    kind: str
    severity: str
    text: str
    data: dict[str, Any]


class AlertOut(ORM):
    id: int
    household_id: int
    device_id: int
    status: str
    opened_at: UtcDatetime
    highest_step: str
    acknowledged_at: UtcDatetime | None
    acknowledged_by_member_id: int | None
    ack_kind: str | None
    resolved_at: UtcDatetime | None
    resolved_by: str | None
    rearm_count: int
    headline: str = ""


class AckIn(BaseModel):
    kind: AckKind = "acknowledge"
    member_id: int | None = None


class FeedbackIn(BaseModel):
    label: Literal["false_alarm", "real"]
    note: str | None = Field(default=None, max_length=500)


class FeedbackOut(ORM):
    id: int
    alert_id: int
    label: str
    note: str | None
    created_at: UtcDatetime


class DeliveryOut(ORM):
    id: int
    alert_id: int | None
    member_id: int
    step: str
    channel: str
    urgent: bool
    title: str
    body: str
    status: str
    status_reason: str | None
    due_at: UtcDatetime
    sent_at: UtcDatetime | None
    late: bool


class PushSubscriptionIn(BaseModel):
    member_id: int
    endpoint: str = Field(max_length=1000)
    p256dh: str = Field(max_length=200)
    auth: str = Field(max_length=100)


class WeeklySummaryOut(BaseModel):
    household_id: int
    period_start: UtcDatetime
    period_end: UtcDatetime
    cooking_sessions: int
    attended_sessions: int
    chimes: int
    family_alerts: int
    resolved_by: dict[str, int]
    false_alarms: int
    device_offline_events: int
    headline: str
    body: str


# --- simulator --------------------------------------------------------------
class ScenarioOut(BaseModel):
    id: str
    title: str
    summary: str
    stove: str


class SimSessionOut(BaseModel):
    token: str
    household_id: int
    device_id: int
    expires_in_s: int


class SimDeviceIn(BaseModel):
    household_id: int
    name: str = Field(default="Simulated kitchen", max_length=60)
    scenario: str | None = None
    loop: bool = True


class SimScenarioIn(BaseModel):
    scenario: str
    loop: bool = True


class SimTimeScaleIn(BaseModel):
    time_scale: float = Field(ge=1.0, le=60.0)


class SimSampleIn(BaseModel):
    t: int = Field(ge=0)
    surface_c: float | None
    ambient_c: float | None
    presence: bool = False
    button: bool = False
    link_up: bool = True
    command: AckKind | None = None


class DetectorOutput(BaseModel):
    t: int
    state: State
    inner: str
    hot: bool
    cooling: bool
    slope: float | None
    absent_s: int
    events: list[dict[str, Any]]
    actions: list[dict[str, Any]]
    next_step: dict[str, Any] | None


class SimDeviceOut(BaseModel):
    device_id: int
    household_id: int
    mode: str
    scenario: str | None
    loop: bool
    sim_t: int
    state: str


class FactoryDeviceOut(BaseModel):
    """A freshly 'manufactured' virtual device, as if unboxed. Simulated."""

    serial: str
    claim_code: str
    qr_payload: str
    simulated: bool = True
