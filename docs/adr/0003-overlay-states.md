# ADR 0003: SENSOR_FAULT and OFFLINE are overlay states

**Status:** Accepted · **Date:** 2026-11

## Context

A sensor fault or lost Wi-Fi can happen at any moment, including mid-alert. Making them ordinary states would lose track of the hazard.

## Decision

The detector keeps an inner hazard state. The reported state is `SENSOR_FAULT` if the reading is invalid for 30 s, else `OFFLINE` if the link has been down 60 s **and** the inner state is calm, else the inner state. During an alert the alert stays visible, because the kitchen chime works without a network. Family actions emitted offline are queued and delivered on reconnect. A fault during an alert tells the family urgently instead of going quiet.

## Consequences

Clear UI semantics, and no silent failure mode. The backend independently watches heartbeats and escalates "lost contact" if a device goes silent mid-alert.
