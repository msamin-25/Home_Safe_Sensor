# ADR 0004: The device decides *when*, the backend decides *who*; deliveries are an idempotent outbox

**Status:** Accepted · **Date:** 2026-11

## Context

Escalation timing must work offline and be covered by vectors. Routing (recipients, quiet hours, plan features, channels) belongs in the cloud. Delivery must survive restarts and never double-notify.

## Decision

The detector emits ladder steps (`notify_primary`, `notify_all`, `notify_sms`). The backend turns each into `Delivery` rows with a unique `dedupe_key = scope:step:member:channel`, so repeats (MQTT QoS 1, restarts) can't enqueue twice. Workers claim rows atomically (`UPDATE … WHERE status='pending'`) and retry with backoff. Stale `sending` rows are retried with the same idempotency key, which every adapter forwards (Web Push `Topic`, email `Message-ID`, SMS idempotency key), so the recipient side de-duplicates. Acknowledged or resolved alerts gate further ladder steps. A new firmware `boot_id` closes a stale open alert as `device_restarted` (found during dashboard testing).

## Consequences

At-least-once attempts with effectively-once delivery. Device events are de-duplicated by `(device, boot_id, seq)`.
