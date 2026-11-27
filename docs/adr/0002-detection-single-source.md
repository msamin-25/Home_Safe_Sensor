# ADR 0002: Detection has one source of truth, gated by golden vectors

**Status:** Accepted · **Date:** 2026-11

## Context

The same detection logic runs on the ESP32 (MicroPython), in the backend simulator (CPython) and in the browser (offline simulator). Three hand-written versions would drift.

## Decision

`shared/detection/stillhot_detect.py` is the reference, written in the MicroPython-compatible subset (no dataclasses, `typing` or `enum`; explicit loops so floating-point order matches JavaScript). The firmware gets a byte-identical copy via `scripts/sync_firmware.py`. The backend imports the file. The TypeScript port mirrors it formula for formula. 18 golden vectors with hand-derived expectations must pass in all three. CI also checks that the firmware copy is identical and the vectors are regenerated.

## Consequences

Behaviour changes start in Python, then the vectors, then the TS port. A trace landing exactly on a threshold is fixed in the scenario, not the code (see `shared/vectors/README.md`).
