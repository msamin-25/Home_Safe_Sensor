"""Notification adapters behind one interface (``Notifier``).

| Channel | Adapter | Status |
| --- | --- | --- |
| inapp | ``InAppNotifier`` | real: WebSocket feed to the dashboard / phone mockup |
| push | ``WebPushNotifier`` | real Web Push (VAPID) when keys are configured |
| email | ``EmailNotifier`` | dev SMTP (e.g. MailHog) if configured, else console |
| sms | ``SmsStubNotifier`` | **STUB**: logs only; interface ready for a provider |
"""

from app.services.notify.base import DeliveryResult, Notification, Notifier
from app.services.notify.registry import get_notifier, notifier_status, set_notifier

__all__ = ["DeliveryResult", "Notification", "Notifier", "get_notifier", "notifier_status", "set_notifier"]
