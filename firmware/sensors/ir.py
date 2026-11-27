"""MLX90614 single-pixel IR thermometer over SMBus (I2C).

RAM 0x06 = ambient (die) temperature, RAM 0x07 = object temperature.
Raw × 0.02 K; bit 15 set = error flag. Any error returns None so the
detector can enter SENSOR_FAULT after its confirmation window.
"""

RAM_TA = 0x06
RAM_TOBJ1 = 0x07


def raw_to_c(raw):
    if raw is None or raw & 0x8000:
        return None
    return round(raw * 0.02 - 273.15, 2)


class MLX90614:
    def __init__(self, i2c, addr=0x5A):
        self.i2c = i2c
        self.addr = addr
        self.errors = 0

    def _read16(self, reg):
        try:
            data = self.i2c.readfrom_mem(self.addr, reg, 3)  # LSB, MSB, PEC
        except OSError:
            self.errors += 1
            return None
        return data[0] | (data[1] << 8)

    def read(self):
        """Return (surface_c, ambient_c); either may be None on error."""
        return raw_to_c(self._read16(RAM_TOBJ1)), raw_to_c(self._read16(RAM_TA))
