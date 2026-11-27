"""MQTT ingest: ``stillhot/{serial}/telemetry|event|status`` → ingest service.

Optional: enabled when ``STILLHOT_MQTT_URL`` is set (docker-compose runs
Mosquitto). Every payload is validated against ``shared/schemas`` first;
invalid payloads are logged and dropped. Commands are published to
``stillhot/{serial}/command``.
"""

from __future__ import annotations

import asyncio
import json
from typing import Any
from urllib.parse import urlparse

from sqlmodel import select

from app.core.logging import get_logger
from app.db import session_scope
from app.models import Device
from app.services import ingest
from app.services.commands import bus
from app.services.payload_schemas import validate

log = get_logger("mqtt")
_publish_tasks: set[asyncio.Task[None]] = set()  # keep references so tasks aren't GC'd


def handle_message(topic: str, payload: bytes) -> str:
    """Process one MQTT message synchronously. Returns a short outcome string."""
    parts = topic.split("/")
    if len(parts) != 3 or parts[0] != "stillhot" or parts[2] not in ("telemetry", "event", "status"):
        return "ignored-topic"
    serial, kind = parts[1], parts[2]
    try:
        data: dict[str, Any] = json.loads(payload)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return "bad-json"
    errors = validate(kind, data)
    if errors:
        log.warning("invalid %s payload from %s: %s", kind, serial, errors[:3])
        return "invalid"
    if data.get("device_id") != serial:
        return "device-mismatch"
    with session_scope() as session:
        device = session.exec(select(Device).where(Device.serial == serial)).first()
        if device is None or device.household_id is None:
            return "unknown-device"
        ingest.touch_device(session, device)
        if kind == "telemetry":
            ingest.record_telemetry(session, device, data)
        elif kind == "event":
            ingest.apply_device_events(session, device, [data])
        else:
            ingest.apply_status(session, device, data)
    return "ok"


async def run(url: str) -> None:  # pragma: no cover - needs a broker
    import aiomqtt

    parsed = urlparse(url)
    host, port = parsed.hostname or "localhost", parsed.port or 1883
    loop = asyncio.get_running_loop()
    while True:
        try:
            async with aiomqtt.Client(
                host, port, username=parsed.username, password=parsed.password
            ) as client:

                def sink(serial: str, msg: dict[str, Any]) -> bool:
                    task = loop.create_task(
                        client.publish(f"stillhot/{serial}/command", json.dumps(msg), qos=1)
                    )
                    _publish_tasks.add(task)
                    task.add_done_callback(_publish_tasks.discard)
                    return True

                bus.add_sink(sink)
                await client.subscribe("stillhot/+/telemetry", qos=1)
                await client.subscribe("stillhot/+/event", qos=1)
                await client.subscribe("stillhot/+/status", qos=1)
                log.info("MQTT connected to %s:%s", host, port)
                try:
                    async for message in client.messages:
                        raw = message.payload
                        body = raw if isinstance(raw, bytes) else str(raw).encode()
                        await asyncio.to_thread(handle_message, str(message.topic), body)
                finally:
                    bus.remove_sink(sink)
        except aiomqtt.MqttError as exc:
            log.warning("MQTT disconnected (%s); retrying in 5 s", exc)
            await asyncio.sleep(5)
