# ADR 0007: Generated STLs are copied into the web app

**Status:** Accepted · **Date:** 2026-11

## Context

CadQuery is a heavy install. A fresh clone should show the 3D device without it.

## Decision

`hardware/enclosure/out/` stays gitignored (the full STEP/STL build is a CI artifact). `make enclosure` also copies the per-part STLs and `manifest.json` into `frontend/public/models/`, which is committed.

## Consequences

Re-run `make enclosure` after changing `enclosure.py`. The CI enclosure job proves the model still builds.
