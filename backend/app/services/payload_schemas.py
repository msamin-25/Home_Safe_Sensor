"""Validate MQTT payloads against ``shared/schemas`` (the contract)."""

from __future__ import annotations

import json
from functools import lru_cache
from typing import Any

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

from app.core.config import get_settings

TOPIC_KINDS = ("telemetry", "event", "status", "command")


@lru_cache
def _validators() -> dict[str, Draft202012Validator]:
    schema_dir = get_settings().shared_dir / "schemas"
    docs = {k: json.loads((schema_dir / f"{k}.schema.json").read_text()) for k in TOPIC_KINDS}
    registry: Registry = Registry()
    for k, doc in docs.items():
        res = Resource.from_contents(doc)
        registry = registry.with_resource(f"{k}.schema.json", res).with_resource(doc["$id"], res)
    return {k: Draft202012Validator(doc, registry=registry) for k, doc in docs.items()}


def validate(kind: str, payload: dict[str, Any]) -> list[str]:
    """Return a list of human-readable errors (empty = valid)."""
    v = _validators()[kind]
    return [f"{'/'.join(str(p) for p in e.path) or '<root>'}: {e.message}" for e in v.iter_errors(payload)]
