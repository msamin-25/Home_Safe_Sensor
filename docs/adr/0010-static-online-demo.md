# ADR 0010: The online demo replays a recording of the real backend

**Status:** Accepted · **Date:** 2026-11

## Context

The web app should be viewable at a public link (for example on Vercel's free Hobby plan) at no cost. A static host can't run the backend, which has background workers, WebSockets and a database. Most pages already run in the browser: the simulator, journeys, hardware, economics and the setup preview. The family app (`/app`) depends on the API. A hosted backend would cost money or need upkeep. It would also need a public sign-in that anyone could misuse.

## Decision

A production build without `VITE_API_URL` (or with `VITE_API_URL=demo`) is the **online demo**. In this mode the family app talks to an in-browser demo server (`frontend/src/features/demo/server.ts`) through the same typed API client. No API request leaves the browser.

The demo server's data is **recorded from the real backend**, not written by hand. `scripts/export_demo_data.py` runs the backend in memory with a fake clock. It plays a fictional week of cooking sessions through the shared detector and the real ingest, escalation and timeline code, and saves what the API returns to the demo account. It also records how the live alert turns out for each reply.

The browser shifts every timestamp so the recording's "now" becomes the visitor's "now". It then re-renders each sentence's clock time. Typed actions (recipients, consent, test message) follow the API's rules. A unit test checks those rules against the recorded responses.

CI re-records the demo (`--check`) and runs the static build end to end, including axe, with a check that nothing is requested from another origin.

## Consequences

- The public link is free and needs no maintenance. A reload starts the demo over.
- When backend wording or behaviour changes, `make demo-data` re-records the demo and CI flags a stale file.
- The demo's "live" moment is fixed: one open alert at Dad's place. Live, looping households need `make dev` with `make sim`.
- Pointing a deployment at a real backend only takes setting `VITE_API_URL`. Hosting that backend is out of scope here.
