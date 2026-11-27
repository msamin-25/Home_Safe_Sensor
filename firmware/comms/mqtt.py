"""MQTT link: stillhot/{device_id}/telemetry|event|status (out), command (in).

* Last will: a retained {"online": false} status, so the backend knows at once.
* Outbox: events and status are queued while offline (bounded; telemetry is
  dropped instead) and flushed in order on reconnect. Payloads follow
  shared/schemas/*.schema.json.
"""

from compat import json
from config import MQTT_KEEPALIVE_S, OUTBOX_MAX


def topic(device_id, kind):
    return "stillhot/%s/%s" % (device_id, kind)


class Link:
    def __init__(self, device_id, host, port=1883, user=None, password=None, client_factory=None):
        self.device_id = device_id
        self.host = host
        self.port = port
        self.user = user
        self.password = password
        self.client_factory = client_factory
        self.client = None
        self.connected = False
        self.outbox = []
        self.dropped = 0
        self.on_command = None

    def _make_client(self):
        if self.client_factory is not None:
            return self.client_factory(self.device_id, self.host, self.port, self.user, self.password)
        from umqtt.simple import MQTTClient  # type: ignore

        return MQTTClient(self.device_id, self.host, port=self.port, user=self.user, password=self.password, keepalive=MQTT_KEEPALIVE_S)

    def connect(self):
        try:
            c = self._make_client()
            c.set_last_will(topic(self.device_id, "status"), json.dumps({"device_id": self.device_id, "online": False}), retain=True, qos=1)
            c.set_callback(self._on_message)
            c.connect()
            c.subscribe(topic(self.device_id, "command"), qos=1)
            self.client = c
            self.connected = True
        except OSError:
            self.connected = False
            return False
        self.flush()
        return True

    def _on_message(self, _topic, msg):
        try:
            cmd = json.loads(msg)
        except ValueError:
            return
        if self.on_command is not None and isinstance(cmd, dict):
            self.on_command(cmd)

    def _send(self, kind, payload, retain=False):
        self.client.publish(topic(self.device_id, kind), json.dumps(payload), retain=retain, qos=1)

    def publish(self, kind, payload, retain=False):
        """Send now if connected; queue events/status otherwise. Returns True if sent."""
        if self.connected:
            try:
                self._send(kind, payload, retain)
                return True
            except OSError:
                self.connected = False
        if kind != "telemetry":
            if len(self.outbox) >= OUTBOX_MAX:
                self.outbox.pop(0)
                self.dropped += 1
            self.outbox.append((kind, payload, retain))
        return False

    def flush(self):
        while self.connected and self.outbox:
            kind, payload, retain = self.outbox[0]
            try:
                self._send(kind, payload, retain)
            except OSError:
                self.connected = False
                return
            self.outbox.pop(0)

    def poll(self):
        if self.connected:
            try:
                self.client.check_msg()
            except OSError:
                self.connected = False

    def disconnect(self):
        if self.client is not None and self.connected:
            try:
                self.client.disconnect()
            except OSError:
                pass
        self.connected = False
