"""Typed bridge to the shared detection reference — the single source of truth.

The backend never re-implements detection. It imports
``shared/detection/stillhot_detect.py`` directly (ADR 0002).
"""

from __future__ import annotations

import importlib.util
import sys
from types import ModuleType
from typing import Any, cast

from app.core.config import get_settings
from app.schemas import StatusPill


def _load() -> ModuleType:
    if "stillhot_detect" in sys.modules:
        return sys.modules["stillhot_detect"]
    path = get_settings().shared_dir / "detection" / "stillhot_detect.py"
    spec = importlib.util.spec_from_file_location("stillhot_detect", path)
    if spec is None or spec.loader is None:  # pragma: no cover - misconfiguration
        raise RuntimeError(f"cannot load detector from {path}")
    module = importlib.util.module_from_spec(spec)
    sys.modules["stillhot_detect"] = module
    spec.loader.exec_module(module)
    return module


_sd = _load()

VERSION: str = cast(str, _sd.VERSION)
DEFAULTS: dict[str, Any] = cast(dict[str, Any], _sd.DEFAULTS)
ALERT_STATES: tuple[str, ...] = cast(tuple[str, ...], _sd.ALERT_STATES)
EPISODE_STATES: tuple[str, ...] = cast(tuple[str, ...], _sd.EPISODE_STATES)

STATUS_PILL: dict[str, tuple[StatusPill, str]] = {
    "IDLE": ("idle", "Idle"),
    "HEATING": ("cooking", "Cooking"),
    "COOKING_ATTENDED": ("cooking", "Cooking"),
    "UNATTENDED_HOT": ("cooking", "Cooking"),
    "COOLING": ("idle", "Cooling down"),
    "LOCAL_ALERT": ("attention", "Attention"),
    "FAMILY_ALERT": ("attention", "Attention"),
    "ACKNOWLEDGED": ("attention", "Attention, acknowledged"),
    "SENSOR_FAULT": ("check", "Needs a check"),
    "OFFLINE": ("offline", "Offline"),
}


def status_for(state: str, online: bool = True) -> tuple[StatusPill, str]:
    if not online:
        return ("offline", "Offline")
    return STATUS_PILL.get(state, ("idle", "Idle"))


class Detector:
    """Thin typed wrapper so the rest of the backend stays mypy-strict."""

    def __init__(self, config: dict[str, Any] | None = None) -> None:
        self._impl: Any = _sd.Detector(_sd.make_config(config or {}))

    def step(self, sample: dict[str, Any]) -> dict[str, Any]:
        return cast(dict[str, Any], self._impl.step(sample))

    @property
    def inner(self) -> str:
        return cast(str, self._impl.inner)


def run_trace(
    samples: list[dict[str, Any]], config: dict[str, Any] | None = None
) -> tuple[list[dict[str, Any]], list[list[Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    return cast(
        tuple[list[dict[str, Any]], list[list[Any]], list[dict[str, Any]], list[dict[str, Any]]],
        _sd.run_trace(samples, config),
    )
