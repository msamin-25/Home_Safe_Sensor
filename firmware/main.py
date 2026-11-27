"""StillHot firmware entry point (MicroPython, ESP32-C3).

Boot → load secrets (or run soft-AP provisioning) → Wi-Fi + MQTT → loop.
All logic lives in app.py so it can be tested on desktop CPython with mocked
hardware (firmware/tests). StillHot is a reminder, not a safety device.
"""

import sys

sys.path.append("lib")

import machine  # type: ignore  # noqa: E402
import time  # noqa: E402

from app import StillHotApp  # noqa: E402
from comms import mqtt, provisioning, wifi  # noqa: E402
from compat import json, ticks_ms  # noqa: E402
import config as C  # noqa: E402
from sensors.battery import Battery  # noqa: E402
from sensors.ir import MLX90614  # noqa: E402
from sensors.pir import PIR  # noqa: E402
from ui.buzzer import Buzzer  # noqa: E402
from ui.led import StatusLED  # noqa: E402


class Button:
    def __init__(self, pin):
        self.pin = pin
        self._pressed = False
        pin.irq(trigger=machine.Pin.IRQ_FALLING, handler=self._irq)

    def _irq(self, _p):
        self._pressed = True

    def pressed(self):
        hit = self._pressed or self.pin.value() == 0
        self._pressed = False
        return hit


class Hardware:
    def __init__(self):
        i2c = machine.SoftI2C(scl=machine.Pin(C.PIN_I2C_SCL), sda=machine.Pin(C.PIN_I2C_SDA), freq=C.I2C_FREQ)
        self.ir = MLX90614(i2c, C.MLX90614_ADDR)
        self.pir = PIR(machine.Pin(C.PIN_PIR, machine.Pin.IN))
        self.button = Button(machine.Pin(C.PIN_BUTTON, machine.Pin.IN, machine.Pin.PULL_UP))
        self.battery = Battery(machine.ADC(machine.Pin(C.PIN_VBAT_SENSE)), machine.Pin(C.PIN_USB_SENSE, machine.Pin.IN))
        pwm = machine.PWM(machine.Pin(C.PIN_BUZZER))
        pwm.duty_u16(0)
        self.buzzer = Buzzer(pwm)
        self.led = StatusLED(machine.Pin(C.PIN_LED_RED, machine.Pin.OUT), machine.Pin(C.PIN_LED_GREEN, machine.Pin.OUT))


def load_json(path):
    try:
        with open(path) as f:
            return json.loads(f.read())
    except (OSError, ValueError):
        return None


def rtc_load():
    try:
        return json.loads(machine.RTC().memory() or b"{}")
    except ValueError:
        return {}


def main():
    hw = Hardware()
    hw.led.show("IDLE")
    secrets = load_json(C.SECRETS_FILE)
    if not secrets or not secrets.get("wifi_ssid"):
        factory = load_json("factory.json") or {}
        secrets = provisioning.serve(factory, C.SECRETS_FILE)
    wifi.connect(secrets["wifi_ssid"], secrets.get("wifi_password", ""))
    link = mqtt.Link(secrets["device_id"], secrets["mqtt_host"], secrets.get("mqtt_port", C.MQTT_PORT),
                     secrets.get("mqtt_user"), secrets.get("mqtt_password"))
    link.connect()
    start = ticks_ms()
    app = StillHotApp(secrets["device_id"], hw, link, lambda: (ticks_ms() - start) // 1000, rtc=rtc_load())
    next_sample = 0
    while True:
        now = (ticks_ms() - start) // 1000
        if now >= next_sample:
            if not link.connected:
                link.connect()
            app.step()
            next_sample = now + C.SAMPLE_PERIOD_S
            if app.should_deep_sleep():
                ms = app.prepare_sleep()
                machine.RTC().memory(app.rtc_blob())
                link.disconnect()
                # Wake on motion (PIR, GPIO3) or the button (GPIO4), or after IDLE_CHECK_S.
                machine.deepsleep(ms)
        hw.buzzer.tick(time.sleep_ms)
        hw.led.tick()
        time.sleep_ms(250)

main()
