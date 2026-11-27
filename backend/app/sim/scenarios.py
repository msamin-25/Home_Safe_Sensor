"""Golden vectors double as simulator scenarios (fictional traces)."""

from __future__ import annotations

import json
from functools import lru_cache
from typing import Any

from app.core.config import get_settings


@lru_cache
def load_scenarios() -> dict[str, dict[str, Any]]:
    vec_dir = get_settings().shared_dir / "vectors"
    out: dict[str, dict[str, Any]] = {}
    for path in sorted(vec_dir.glob("[0-9][0-9]-*.json")):
        doc: dict[str, Any] = json.loads(path.read_text())
        out[doc["id"]] = doc
    return out


def get_scenario(scenario_id: str) -> dict[str, Any]:
    scenarios = load_scenarios()
    if scenario_id not in scenarios:
        raise KeyError(scenario_id)
    return scenarios[scenario_id]
