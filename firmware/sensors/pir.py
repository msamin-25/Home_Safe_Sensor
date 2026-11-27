"""PIR motion sensor. Rising edges are latched by an IRQ between samples, so a
person moving briefly between two 10-second samples is not missed."""


class PIR:
    def __init__(self, pin):
        self.pin = pin
        self._edge = False
        try:
            pin.irq(trigger=pin.IRQ_RISING, handler=self._on_edge)
        except AttributeError:  # test doubles without IRQ support
            pass

    def _on_edge(self, _pin=None):
        self._edge = True

    def motion_since_last(self):
        hit = self._edge or bool(self.pin.value())
        self._edge = False
        return hit
