# ADR 0001: One monorepo

**Status:** Accepted · **Date:** 2026-11

## Context

StillHot spans hardware (CAD, BOM), firmware, a backend, a web app and the detection algorithm that all of them must agree on.

## Decision

Keep everything in one repository: `shared/` (detection, golden vectors, MQTT schemas), `hardware/`, `firmware/`, `backend/`, `frontend/`, `docs/`. One `Makefile` drives install, dev, test, lint, simulation and the enclosure build. CI runs every part on every change.

## Consequences

A single PR can change the algorithm, its vectors and all three implementations atomically. The cost: mixed toolchains (Python, Node, CadQuery) in one CI. Jobs are split so a frontend change doesn't wait on CAD.
