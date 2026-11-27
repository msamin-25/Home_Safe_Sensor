"""Gentle chime: two soft notes every 30 s, capped at CHIME_MAX_S, then silent
(the LED keeps blinking). Calm, not alarming."""

from compat import ticks_diff, ticks_ms
from config import CHIME_MAX_S

NOTES = ((2700, 120), (2200, 160))
PERIOD_MS = 30000


class Buzzer:
    def __init__(self, pwm):
        self.pwm = pwm
        self.active = False
        self.started = None
        self.last = None
        self.played = 0

    def start(self):
        if not self.active:
            self.active = True
            self.started = ticks_ms()
            self.last = None

    def stop(self):
        self.active = False
        self._silence()

    def _silence(self):
        try:
            self.pwm.duty_u16(0)
        except AttributeError:
            pass

    def tick(self, sleep_ms=None):
        """Call often; plays the chime when due. Returns True if it played."""
        if not self.active:
            return False
        now = ticks_ms()
        if ticks_diff(now, self.started) > CHIME_MAX_S * 1000:
            self._silence()
            return False
        if self.last is not None and ticks_diff(now, self.last) < PERIOD_MS:
            return False
        self.last = now
        for freq, ms in NOTES:
            self.pwm.freq(freq)
            self.pwm.duty_u16(8000)  # quiet
            if sleep_ms:
                sleep_ms(ms)
        self._silence()
        self.played += 1
        return True
