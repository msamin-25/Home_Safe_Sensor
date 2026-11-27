"""Real Web Push (VAPID) via pywebpush. Disabled until VAPID keys are set."""

from __future__ import annotations

import json
from typing import Any

from app.core.config import get_settings
from app.core.logging import get_logger
from app.services.notify.base import DeliveryResult, Notification

log = get_logger("notify.push")


class WebPushNotifier:
    channel = "push"

    def configured(self) -> bool:
        s = get_settings()
        return bool(s.vapid_private_key and s.vapid_public_key)

    def send(self, n: Notification) -> DeliveryResult:
        if not n.push_subscriptions:
            return DeliveryResult(ok=False, skipped=True, detail="member has no push subscription")
        if not self.configured():
            return DeliveryResult(ok=False, skipped=True, detail="VAPID keys not configured")
        from pywebpush import WebPushException, webpush

        s = get_settings()
        payload = json.dumps(
            {"title": n.title, "body": n.body, "alert_id": n.alert_id, "step": n.step, "actions": n.actions}
        )
        delivered = 0
        errors: list[str] = []
        for sub in n.push_subscriptions:
            info: dict[str, Any] = {
                "endpoint": sub["endpoint"],
                "keys": {"p256dh": sub["p256dh"], "auth": sub["auth"]},
            }
            try:
                webpush(
                    subscription_info=info,
                    data=payload,
                    vapid_private_key=s.vapid_private_key,
                    vapid_claims={"sub": s.vapid_subject},
                    # Topic: the push service replaces an undelivered message
                    # with the same topic, so a retry can't double-notify.
                    headers={
                        "Topic": n.idempotency_key.replace(":", "-")[:32],
                        "Urgency": "high" if n.urgent else "normal",
                    },
                    ttl=3600,
                )
                delivered += 1
            except WebPushException as exc:  # pragma: no cover - network
                errors.append(str(exc)[:200])
        if delivered:
            return DeliveryResult(ok=True, detail=f"pushed to {delivered} subscription(s)")
        log.warning("web push failed: %s", errors)  # pragma: no cover - network
        return DeliveryResult(ok=False, detail="; ".join(errors))  # pragma: no cover - network
