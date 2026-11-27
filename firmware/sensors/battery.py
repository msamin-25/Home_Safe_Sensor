"""Backup battery (2×AAA via a 1:1 divider) and USB presence."""

from config import BATTERY_EMPTY_V, BATTERY_FULL_V


def volts_to_pct(v):
    if v is None:
        return None
    pct = (v - BATTERY_EMPTY_V) / (BATTERY_FULL_V - BATTERY_EMPTY_V) * 100
    return max(0, min(100, int(round(pct))))


class Battery:
    def __init__(self, adc, usb_pin, divider=2.0, vref=3.3):
        self.adc = adc
        self.usb_pin = usb_pin
        self.divider = divider
        self.vref = vref

    def volts(self):
        try:
            raw = self.adc.read_u16()
        except OSError:
            return None
        return round(raw / 65535 * self.vref * self.divider, 3)

    def percent(self):
        return volts_to_pct(self.volts())

    def on_usb(self):
        return bool(self.usb_pin.value())
