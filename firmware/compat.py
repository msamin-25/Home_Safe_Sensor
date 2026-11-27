"""Tiny shims so the same code runs on MicroPython and CPython (tests)."""

try:  # MicroPython
    import ujson as json  # type: ignore
except ImportError:  # CPython
    import json  # noqa: F401

try:
    from time import ticks_diff, ticks_ms  # type: ignore
except ImportError:
    import time as _time

    def ticks_ms():
        return int(_time.monotonic() * 1000)

    def ticks_diff(a, b):
        return a - b


def monotonic_s():
    return ticks_ms() // 1000
