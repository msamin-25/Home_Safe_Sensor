# ADR 0008: Quiet hours skip the first message, never the escalation

**Status:** Accepted · **Date:** 2026-11

## Context

Caregivers want sleep. An unresolved hot stove still matters.

## Decision

During a member's quiet hours they're skipped for the `primary` step (the next person in order is told; if everyone is quiet, the first person is told anyway). They're still included at the `all` step (T+5 min) and for urgent messages (lost contact, sensor fault during an alert). Non-urgent messages (offline, battery, unplugged, sensor check) wait until quiet hours end.

## Consequences

Explained in the app next to the quiet-hours setting. Covered by `backend/tests/test_services.py`.
