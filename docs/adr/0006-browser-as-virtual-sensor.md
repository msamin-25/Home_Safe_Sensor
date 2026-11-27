# ADR 0006: In backend mode the browser's kitchen model is the virtual sensor

**Status:** Accepted · **Date:** 2026-11

## Context

The Kitchen Simulator must work fully offline and switch to the real backend when it's running, without maintaining two kitchen physics models.

## Decision

The thermal and sensor model lives once, in TypeScript. Offline, the TS detector runs locally. In backend mode the browser POSTs each sample to a sandbox virtual device. The backend runs the shared Python detector and the real escalation and notification pipeline, and the family phone receives in-app notifications over the household WebSocket. `make sim` scenario playback uses golden-vector traces server-side.

## Consequences

Backend mode is a true end-to-end test of production code. Sandbox households expire after 2 hours.
