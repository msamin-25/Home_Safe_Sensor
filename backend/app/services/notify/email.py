"""Email via a dev SMTP server (MailHog/Mailpit) if configured, else console."""

from __future__ import annotations

import smtplib
from email.message import EmailMessage

from app.core.config import get_settings
from app.core.logging import get_logger
from app.services.notify.base import DeliveryResult, Notification

log = get_logger("notify.email")


class EmailNotifier:
    channel = "email"

    def __init__(self) -> None:
        self.outbox: list[EmailMessage] = []  # last messages (console mode), for tests and the dev UI

    def build(self, n: Notification) -> EmailMessage:
        s = get_settings()
        msg = EmailMessage()
        msg["From"] = s.smtp_from
        msg["To"] = n.email or ""
        msg["Subject"] = n.title
        msg["Message-ID"] = f"<{n.idempotency_key.replace(':', '.')}@stillhot.example>"
        msg.set_content(
            f"{n.body}\n\n"
            "StillHot is a reminder, not a certified safety device. It does not turn off the stove.\n"
            "Manage alerts: http://localhost:5173/app\n"
        )
        return msg

    def send(self, n: Notification) -> DeliveryResult:
        if not n.email:
            return DeliveryResult(ok=False, skipped=True, detail="member has no email")
        msg = self.build(n)
        s = get_settings()
        if s.smtp_host:
            try:
                with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=5) as smtp:
                    smtp.send_message(msg)
                return DeliveryResult(ok=True, detail=f"sent via {s.smtp_host}")
            except OSError as exc:
                return DeliveryResult(ok=False, detail=f"smtp error: {exc}")
        self.outbox.append(msg)
        del self.outbox[:-50]
        log.info("[EMAIL console] to=%s subject=%r", n.email, n.title)
        return DeliveryResult(ok=True, detail="console (no SMTP configured)")
