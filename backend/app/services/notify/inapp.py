"""In-app notifications over the household WebSocket feed."""

from __future__ import annotations

from app.services.hub import hub
from app.services.notify.base import DeliveryResult, Notification


class InAppNotifier:
    channel = "inapp"

    def send(self, n: Notification) -> DeliveryResult:
        hub.publish(
            n.household_id,
            {
                "type": "notification",
                "id": n.idempotency_key,
                "alert_id": n.alert_id,
                "member_id": n.member_id,
                "member_name": n.member_name,
                "step": n.step,
                "title": n.title,
                "body": n.body,
                "urgent": n.urgent,
                "actions": n.actions,
            },
        )
        return DeliveryResult(ok=True, detail="published to household feed")
