"""SMS — STUB. Logs the message instead of sending it.

The interface is final; a provider adapter (e.g. any SMS API with an
idempotency key) replaces ``_send_via_provider``. Never commit credentials.
SMS fallback is an alert-plan feature.
"""

from __future__ import annotations

from app.core.logging import get_logger
from app.services.notify.base import DeliveryResult, Notification

log = get_logger("notify.sms")


class SmsStubNotifier:
    channel = "sms"

    def __init__(self) -> None:
        self.sent: list[tuple[str, str, str]] = []  # (phone, body, idempotency_key)

    def send(self, n: Notification) -> DeliveryResult:
        if not n.phone:
            return DeliveryResult(ok=False, skipped=True, detail="member has no phone number")
        self.sent.append((n.phone, n.body, n.idempotency_key))
        del self.sent[:-50]
        log.info("[SMS STUB] to=%s key=%s body=%r", n.phone, n.idempotency_key, n.body)
        return DeliveryResult(ok=True, detail="SMS stub: logged, not sent")
