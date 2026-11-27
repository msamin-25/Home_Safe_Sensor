"""StillHot firmware core — hardware-independent and testable on CPython.

Every SAMPLE_PERIOD_S: read the IR sensor, the latched PIR and the button →
run the shared detector (lib/stillhot_detect.py, identical to shared/) →
drive the chime and LED → publish telemetry, events and actions over MQTT.

Power policy: on USB the device stays awake. On the backup battery it deep-
sleeps while the stove is calm and cold, waking on motion, the button or a
timer, and stays awake while anything is hot or an alert is open. The boot
id and sequence number survive deep sleep in RTC memory, so the backend does
not mistake a wake-up for a reboot.
"""

from compat import json
from config import FIRMWARE_VERSION, IDLE_CHECK_S, STATUS_PERIOD_S
from stillhot_detect import VERSION as DETECTOR_VERSION
from stillhot_detect import Detector, make_config

FAMILY_COMMANDS = ("acknowledge", "calling", "false_alarm")
CALM_INNER = ("IDLE",)


def new_boot_id(randbytes=None):
    if randbytes is None:
        try:
            import os

            randbytes = os.urandom
        except (ImportError, AttributeError):  # pragma: no cover
            return "boot"
    return "".join("%02x" % b for b in randbytes(6))


class StillHotApp:
    def __init__(self, device_id, hw, link, clock_s, rtc=None, config=None, randbytes=None):
        """hw: object with .ir .pir .button .battery .buzzer .led (see main.py).
        link: comms.mqtt.Link (or a test double). clock_s: seconds since boot.
        rtc: dict-like persisted across deep sleep (machine.RTC memory)."""
        self.device_id = device_id
        self.hw = hw
        self.link = link
        self.clock_s = clock_s
        self.rtc = rtc if rtc is not None else {}
        self.detector = Detector(make_config(config or {}))
        self.boot_id = self.rtc.get("boot_id") or new_boot_id(randbytes)
        self.seq = int(self.rtc.get("seq", 0))
        self.t_offset = int(self.rtc.get("t", 0))
        self.pending_command = None
        self.last_status_t = None
        self.was_on_usb = None
        self.last_out = None
        link.on_command = self.on_command

    # -------------------------------------------------------------- commands
    def on_command(self, cmd):
        kind = cmd.get("command")
        if kind in FAMILY_COMMANDS:
            self.pending_command = kind
        elif kind == "test_alert":
            self.hw.buzzer.start()
        elif kind == "identify":
            self.hw.led.show("LOCAL_ALERT")

    # ----------------------------------------------------------------- loop
    def now(self):
        return self.t_offset + int(self.clock_s())

    def _next_seq(self):
        self.seq += 1
        return self.seq

    def read_sample(self, t):
        surface, ambient = self.hw.ir.read()
        sample = {
            "t": t,
            "surface_c": surface,
            "ambient_c": ambient,
            "presence": self.hw.pir.motion_since_last(),
            "button": self.hw.button.pressed(),
            "link_up": self.link.connected,
        }
        if self.pending_command:
            sample["command"] = self.pending_command
            self.pending_command = None
        return sample

    def step(self):
        self.link.poll()
        t = self.now()
        sample = self.read_sample(t)
        out = self.detector.step(sample)
        self.last_out = out
        self._drive_outputs(out)
        self._publish(sample, out)
        self._maybe_status(t)
        return out

    def _drive_outputs(self, out):
        for a in out["actions"]:
            if a["type"] == "local_alert_start":
                self.hw.buzzer.start()
            elif a["type"] == "local_alert_stop":
                self.hw.buzzer.stop()
        self.hw.led.show(out["state"])

    def _publish(self, sample, out):
        self.link.publish("telemetry", {
            "device_id": self.device_id, "seq": self._next_seq(), "t": out["t"],
            "surface_c": sample["surface_c"], "ambient_c": sample["ambient_c"],
            "presence": bool(sample["presence"]), "button": bool(sample["button"]),
            "state": out["state"], "slope": out["slope"], "absent_s": out["absent_s"],
        })
        for ev in out["events"]:
            data = dict((k, v) for k, v in ev.items() if k not in ("t", "type"))
            self.link.publish("event", self._event("event", ev["type"], out, data))
        for a in out["actions"]:
            data = dict((k, v) for k, v in a.items() if k not in ("t", "type", "queued"))
            if a["type"].startswith("notify_"):
                data["surface_c"] = sample["surface_c"]
            payload = self._event("action", a["type"], out, data)
            if a.get("queued"):
                payload["queued"] = True
            self.link.publish("event", payload)

    def _event(self, kind, etype, out, data):
        return {
            "device_id": self.device_id, "boot_id": self.boot_id, "seq": self._next_seq(), "t": out["t"],
            "kind": kind, "type": etype, "state": out["state"], "data": data,
        }

    def status(self):
        pct = self.hw.battery.percent()
        on_usb = self.hw.battery.on_usb()
        return {
            "device_id": self.device_id, "online": True, "boot_id": self.boot_id, "fw": FIRMWARE_VERSION,
            "detector_version": DETECTOR_VERSION, "power": "usb" if on_usb else "battery",
            "connectivity": "wifi", "battery_pct": pct, "uptime_s": self.now(),
            "unplugged": not on_usb,
        }

    def _maybe_status(self, t):
        on_usb = self.hw.battery.on_usb()
        changed = self.was_on_usb is not None and on_usb != self.was_on_usb
        due = self.last_status_t is None or t - self.last_status_t >= STATUS_PERIOD_S
        if changed or due:
            # Battery-low and unplugged notices are de-duplicated per day by the backend.
            self.link.publish("status", self.status(), retain=True)
            self.last_status_t = t
        self.was_on_usb = on_usb

    # ---------------------------------------------------------------- power
    def should_deep_sleep(self):
        """Only on battery, only when calm: nothing hot, no alert, nothing pending."""
        out = self.last_out
        if out is None or self.hw.battery.on_usb():
            return False
        if out["inner"] not in CALM_INNER or out["hot"] or out["state"] == "SENSOR_FAULT":
            return False
        if self.link.outbox or self.pending_command:
            return False
        return True

    def prepare_sleep(self, sleep_s=IDLE_CHECK_S):
        """Persist what must survive deep sleep; return the sleep duration in ms."""
        self.rtc["boot_id"] = self.boot_id
        self.rtc["seq"] = self.seq
        self.rtc["t"] = self.now() + sleep_s
        return sleep_s * 1000

    def rtc_blob(self):
        return json.dumps(self.rtc)
