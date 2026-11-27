"""Status light. Never the only cue (paired with chime and app status)."""

COLOURS = {
    "IDLE": (0, 1),  # (red, green)
    "COOLING": (0, 1),
    "HEATING": (1, 1),  # amber
    "COOKING_ATTENDED": (1, 1),
    "UNATTENDED_HOT": (1, 1),
    "LOCAL_ALERT": (1, 0),  # red (blinks)
    "FAMILY_ALERT": (1, 0),
    "ACKNOWLEDGED": (1, 0),
    "SENSOR_FAULT": (1, 0),
    "OFFLINE": (0, 1),
}
BLINK = ("LOCAL_ALERT", "FAMILY_ALERT", "ACKNOWLEDGED", "SENSOR_FAULT")


class StatusLED:
    def __init__(self, red, green):
        self.red = red
        self.green = green
        self.state = "IDLE"
        self._phase = 0

    def show(self, state):
        self.state = state
        self._apply(True)

    def tick(self):
        if self.state in BLINK:
            self._phase ^= 1
            self._apply(self._phase == 1)

    def _apply(self, on):
        r, g = COLOURS.get(self.state, (0, 0))
        self.red.value(r if on else 0)
        self.green.value(g if on else 0)
