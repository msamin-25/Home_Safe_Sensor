"""The adapter interface."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol


@dataclass(frozen=True)
class Notification:
    household_id: int
    member_id: int
    member_name: str
    step: str
    title: str
    body: str
    urgent: bool
    # Stable per (alert, step, member, channel). Adapters pass it to providers
    # that support de-duplication (Web Push ``Topic``, email Message-ID, SMS
    # idempotency keys) so a retried send can't notify twice.
    idempotency_key: str
    alert_id: int | None = None
    email: str | None = None
    phone: str | None = None
    push_subscriptions: list[dict[str, Any]] = field(default_factory=list)
    actions: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class DeliveryResult:
    ok: bool
    detail: str = ""
    skipped: bool = False  # e.g. channel not configured for this member


class Notifier(Protocol):
    channel: str

    def send(self, n: Notification) -> DeliveryResult: ...
