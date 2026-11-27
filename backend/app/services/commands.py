"""Cloud → device commands (acknowledge, false alarm, test alert...).

Delivery paths, in order: the simulator (in-process), MQTT
(``stillhot/{serial}/command``) when a broker is connected, and the response
body of the device's next HTTPS ingest call. Commands are small and safe to
deliver more than once; the detector ignores an acknowledgement outside an
alert.
"""

from __future__ import annotations

import threading
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from app.core.logging import get_logger

log = get_logger("commands")

CommandSink = Callable[[str, dict[str, Any]], bool]


class CommandBus:
    def __init__(self) -> None:
        self._pending: dict[str, list[dict[str, Any]]] = {}
        self._sinks: list[CommandSink] = []
        self._lock = threading.Lock()

    def add_sink(self, sink: CommandSink) -> None:
        self._sinks.append(sink)

    def remove_sink(self, sink: CommandSink) -> None:
        if sink in self._sinks:
            self._sinks.remove(sink)

    def send(self, serial: str, command: str, alert_id: int | None = None, by: str = "") -> dict[str, Any]:
        msg: dict[str, Any] = {
            "command": command,
            "alert_id": alert_id,
            "issued_at": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            "by": by[:80],
        }
        for sink in list(self._sinks):
            try:
                if sink(serial, msg):
                    log.info("command %s → %s via %s", command, serial, getattr(sink, "__name__", "sink"))
                    return msg
            except Exception:  # a broken sink must not lose the command
                log.exception("command sink failed")
        with self._lock:
            self._pending.setdefault(serial, []).append(msg)
        return msg

    def drain(self, serial: str) -> list[dict[str, Any]]:
        with self._lock:
            return self._pending.pop(serial, [])


bus = CommandBus()
