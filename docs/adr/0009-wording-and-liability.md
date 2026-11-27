# ADR 0009: Wording rules: reminder, not a safety device

**Status:** Accepted · **Date:** 2026-11

## Context

Liability and trust both depend on what StillHot claims.

## Decision

All copy says StillHot is a reminder, not a certified safety device. It doesn't turn off the stove and can't catch everything. Never use "fire", "emergency" or "guaranteed" (an ESLint rule checks string literals, and a backend test checks every notification template). Every alert offers a next action. The timeline describes cooking events, never minute-by-minute movement. Simulated devices, estimates and stubs are labelled in the UI and the code. Certifications are listed only as a roadmap.

## Consequences

Some sentences are longer than marketing would like. That's intentional.
