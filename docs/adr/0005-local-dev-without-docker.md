# ADR 0005: `make dev` works with or without Docker

**Status:** Accepted · **Date:** 2026-11

## Context

The brief asks for docker-compose (Postgres, Mosquitto). Not every machine has Docker, and this one didn't.

## Decision

`make dev` runs `docker compose up` when Docker is available. Otherwise `scripts/dev-local.sh` runs the API on SQLite with HTTPS ingest and no broker, plus Vite. The schema is always created by Alembic migrations at startup (in-memory test DBs use `create_all`).

## Consequences

Same app code on both paths. MQTT ingest is exercised by unit tests and the compose stack, not by local mode. docker-compose was written but could not be run on the build machine.
