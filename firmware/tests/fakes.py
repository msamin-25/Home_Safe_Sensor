"""Test doubles for MicroPython hardware."""


class FakeI2C:
    def __init__(self, regs=None, fail=False):
        self.regs = regs or {}
        self.fail = fail

    def readfrom_mem(self, addr, reg, n):
        if self.fail:
            raise OSError("ENODEV")
        raw = self.regs.get(reg, 0)
        return bytes([raw & 0xFF, (raw >> 8) & 0xFF, 0])


class FakePin:
    IRQ_RISING = 1
    IRQ_FALLING = 2

    def __init__(self, v=0):
        self.v = v
        self.handler = None
        self.writes = []

    def value(self, v=None):
        if v is None:
            return self.v
        self.v = v
        self.writes.append(v)

    def irq(self, trigger=None, handler=None):
        self.handler = handler


class FakeADC:
    def __init__(self, raw=60000, fail=False):
        self.raw = raw
        self.fail = fail

    def read_u16(self):
        if self.fail:
            raise OSError("adc")
        return self.raw


class FakePWM:
    def __init__(self):
        self.calls = []

    def freq(self, f):
        self.calls.append(("freq", f))

    def duty_u16(self, d):
        self.calls.append(("duty", d))


class FakeMQTTClient:
    def __init__(self, *args, **kwargs):
        self.published = []
        self.subscribed = []
        self.will = None
        self.callback = None
        self.inbox = []
        self.fail_connect = False
        self.fail_publish = False

    def set_last_will(self, topic, msg, retain=False, qos=0):
        self.will = (topic, msg, retain)

    def set_callback(self, cb):
        self.callback = cb

    def connect(self):
        if self.fail_connect:
            raise OSError("ECONNREFUSED")

    def subscribe(self, topic, qos=0):
        self.subscribed.append(topic)

    def publish(self, topic, msg, retain=False, qos=0):
        if self.fail_publish:
            raise OSError("EPIPE")
        self.published.append((topic, msg, retain))

    def check_msg(self):
        while self.inbox:
            t, m = self.inbox.pop(0)
            self.callback(t, m)

    def disconnect(self):
        pass


class ScriptedSensors:
    """Feeds a golden-vector trace to the app as if it came from hardware."""

    def __init__(self, samples):
        self.samples = samples
        self.i = 0

    @property
    def current(self):
        return self.samples[min(self.i, len(self.samples) - 1)]


class FakeIR:
    def __init__(self, script):
        self.script = script

    def read(self):
        s = self.script.current
        return s.get("surface_c"), s.get("ambient_c")


class FakePIRDev:
    def __init__(self, script):
        self.script = script

    def motion_since_last(self):
        return bool(self.script.current.get("presence"))


class FakeButton:
    def __init__(self, script):
        self.script = script

    def pressed(self):
        return bool(self.script.current.get("button"))


class FakeBattery:
    def __init__(self, usb=True, pct=90):
        self.usb = usb
        self.pct = pct

    def percent(self):
        return self.pct

    def on_usb(self):
        return self.usb


class FakeBuzzer:
    def __init__(self):
        self.active = False
        self.starts = 0

    def start(self):
        if not self.active:
            self.starts += 1
        self.active = True

    def stop(self):
        self.active = False


class FakeLED:
    def __init__(self):
        self.state = None

    def show(self, s):
        self.state = s


class FakeHW:
    def __init__(self, samples, usb=True):
        self.script = ScriptedSensors(samples)
        self.ir = FakeIR(self.script)
        self.pir = FakePIRDev(self.script)
        self.button = FakeButton(self.script)
        self.battery = FakeBattery(usb=usb)
        self.buzzer = FakeBuzzer()
        self.led = FakeLED()
