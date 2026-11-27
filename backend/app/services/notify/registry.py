"""Channel → adapter registry (swappable in tests)."""

from __future__ import annotations

from app.core.config import get_settings
from app.services.notify.base import Notifier
from app.services.notify.email import EmailNotifier
from app.services.notify.inapp import InAppNotifier
from app.services.notify.sms import SmsStubNotifier
from app.services.notify.webpush import WebPushNotifier

_push = WebPushNotifier()
_registry: dict[str, Notifier] = {
    "inapp": InAppNotifier(),
    "push": _push,
    "email": EmailNotifier(),
    "sms": SmsStubNotifier(),
}


def get_notifier(channel: str) -> Notifier:
    return _registry[channel]


def set_notifier(channel: str, notifier: Notifier) -> None:
    _registry[channel] = notifier


def notifier_status() -> dict[str, str]:
    return {
        "inapp": "live",
        "push": "live" if _push.configured() else "not configured (set VAPID keys)",
        "email": "smtp" if get_settings().smtp_host else "console",
        "sms": "stub (logs only)",
    }
