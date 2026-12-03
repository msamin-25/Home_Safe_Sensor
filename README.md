# StillHot

A small stick-on sensor above the stove. If the stove is **still hot after several minutes and nobody is in the
kitchen**, it chimes gently in the kitchen first, then tells **family members' phones**.

> **StillHot is a reminder, not a certified safety device.** It does not turn off the stove, has no camera and no
> microphone, and cannot guarantee that every problem is noticed. Every person, home, price and sensor trace in this
> repository is fictional or a labelled estimate.

![Kitchen Simulator](docs/screenshots/simulator.png)

## Quick start (one command)

```bash
make dev
```

- **With Docker:** starts backend, frontend, Postgres, Mosquitto (MQTT) and Mailpit (dev email).
- **Without Docker:** `scripts/dev-local.sh` creates `.venv`, installs dependencies on first run, then starts the
  API on SQLite (HTTPS ingest, no broker) and the Vite dev server. Nothing is installed globally
  (see [Costs nothing, installs nothing globally](#costs-nothing-installs-nothing-globally)).

| What | URL |
| --- | --- |
| App | http://localhost:5173 |
| Simulator (hero story) | http://localhost:5173/simulator?scenario=04-walked-away-and-left |
| Family app | http://localhost:5173/app (demo: `amina@example.com` / `stillhot-demo`, dev only) |
| API docs (OpenAPI) | http://localhost:8000/docs · [docs/api](docs/api/README.md) |

In a second terminal, `make sim` makes the dashboard come alive: three simulated households loop through stories.

**Try the definition of done:**
1. Open the simulator, set **Speed** to 60× and press **Play** on *Walked away and left*.
2. Watch the chime, then **Amina's phone** gets the message. Tap **Acknowledge**.
3. Open **Journeys → Amina** and scroll the storyboard (press *Play this moment* on the clips).
4. Open **Hardware**, drag to rotate the 3D device, click parts for their cost at each volume.
5. Open **Economics** and change the price, volume and channel mix.

## Online demo on Vercel (free)

The web app deploys as a **static site**, with no server, on Vercel's free Hobby plan (for personal, non-commercial
projects). Every page works there:

- The simulator, journeys, hardware explorer, economics and setup preview run in the browser, as they do locally.
- The family app (`/app`) runs on a recording of the real backend, replayed in the browser. The recording is a
  fictional week for the three demo households, with a live alert at Dad's place that you can reply to. See
  [ADR 0010](docs/adr/0010-static-online-demo.md).
- No request leaves the site, and a reload starts the demo over.

**To deploy:**

1. Sign in at [vercel.com](https://vercel.com) with GitHub. The Hobby plan is free.
2. **Add New → Project**, then import this repository.
3. Set **Root Directory** to `frontend` and keep **Include files outside the root directory** on (the app imports
   the golden vectors from `shared/`). Don't add environment variables. [`frontend/vercel.json`](frontend/vercel.json)
   already sets the install and build commands, the `dist` output, the page-refresh routing and the security headers.
4. Press **Deploy**. Each push to `main` redeploys, and pull requests get their own preview links.

It uses no Vercel functions, databases or paid add-ons, only static files. `make e2e-demo` runs the exact
production build locally with no backend: every route, the family-app reply flow, the simulator story, the setup
preview, axe checks, and a check that nothing is requested from another origin. After changing backend wording or
behaviour, `make demo-data` re-records the demo, and CI fails if the recording is stale.

## What's inside

| Path | What |
| --- | --- |
| [`shared/detection`](shared/detection) | **The detection state machine**: the single source of truth, MicroPython-compatible. [Spec and threshold rationale](shared/detection/README.md). |
| [`shared/vectors`](shared/vectors) | 18 golden vectors (sensor trace in → expected states, actions and events out), hand-derived. Also the simulator's guided stories. |
| [`shared/schemas`](shared/schemas) | JSON Schemas for the MQTT telemetry, event, status and command payloads. |
| [`backend`](backend) | FastAPI · SQLModel · Alembic. Households, members and roles, device claim via QR, alerts with an idempotent escalation outbox, plain-language timeline, WebSocket feed, MQTT and HTTPS ingest, device simulator. |
| [`frontend`](frontend) | React 19 + TS strict · Vite · Tailwind tokens · Radix · Framer Motion · Zustand · TanStack Query · Recharts · React Three Fiber · Storybook. |
| [`firmware`](firmware) | MicroPython for ESP32-C3: drivers, detector copy, MQTT with last-will and an offline outbox, soft-AP/QR provisioning, deep-sleep policy. Tested on CPython with mocks. |
| [`hardware`](hardware) | [BOM](hardware/bom.csv) at 1/100/1k/10k (estimates), [wiring](hardware/wiring.svg), [schematic](hardware/schematic.md), [CadQuery enclosure](hardware/enclosure/enclosure.py), [assembly and mounting guide](hardware/assembly-guide.md). |
| [`docs`](docs) | [Architecture](docs/architecture.md), [ADRs](docs/adr), [personas](docs/personas.md), [journeys](docs/journeys.md), [certification roadmap](docs/certification-roadmap.md), [privacy](docs/privacy.md). |

```mermaid
flowchart LR
  S["Sensor: IR + PIR + ESP32-C3<br/>shared detector on-device"] -- MQTT / HTTPS --> B["FastAPI backend<br/>ingest · alerts · outbox"]
  SIM["Simulator: virtual devices<br/>same shared detector"] --> B
  B --> DB[(Postgres / SQLite)]
  B -- Web Push · email · SMS stub --> P["Family phones"]
  B -- WebSocket --> W["Web app: simulator · journeys<br/>family app · setup · hardware · economics"]
```

## Screenshots

| Journeys | Family app |
| --- | --- |
| ![Journeys](docs/screenshots/journeys.png) | ![Family app](docs/screenshots/dashboard.png) |
| **Setup: mounting guide** | **Hardware explorer** |
| ![Setup](docs/screenshots/setup.png) | ![Hardware](docs/screenshots/hardware.png) |
| **Economics** | |
| ![Economics](docs/screenshots/economics.png) | |

## Tests and quality

```bash
make test    # detection vectors ×3 implementations, backend (≥85% services coverage), firmware, frontend unit
make e2e     # Playwright: simulator story (offline + backend), setup wizard, acknowledging an alert, axe on every page
make e2e-demo  # the static online demo (production build, no backend), as deployed to Vercel
make lint    # ruff, mypy --strict, eslint, tsc --noEmit
make storybook
```

CI (`.github/workflows/ci.yml`) runs the backend, golden-vector parity (Python reference, byte-identical firmware
copy, TS port), frontend, and e2e plus axe (WCAG 2.2 AA, light and dark). The CadQuery enclosure build
(`.github/workflows/enclosure.yml`) runs only when `hardware/enclosure/` changes, or by hand.

## Costs nothing, installs nothing globally

**No money is needed to run, test or develop this project.**

- Every dependency is free and open source (npm and PyPI packages, the Atkinson Hyperlegible font served from
  `node_modules`, and the Postgres, Mosquitto and Mailpit Docker images).
- The app calls no paid service: no cloud, analytics, maps, AI or SMS provider, and no API keys. SMS is a stub that
  only logs. Email prints to the console unless you point it at a local mail catcher. Web Push stays off until you
  generate your own free VAPID keys (`make vapid`), and browser push services are free.
- You don't need to buy any hardware. The simulator stands in for the sensor. The BOM prices are estimates of what a
  physical device *would* cost, for planning only.
- **GitHub Actions** uses only GitHub-hosted Linux runners, and every job has a hard time limit.
  - **Public repositories:** these runners are free with unlimited minutes.
  - **Private repositories on GitHub Free:** 2,000 free minutes a month. When the minutes run out, workflows stop
    rather than bill you, unless you've added a payment method *and* raised your Actions budget above $0. You can
    check under *Settings → Billing and licensing → Budgets and alerts*.
  - Artifacts are kept for 3 days.

**Nothing is installed globally.** There are no global npm or pip installs, no system services, no login items and
no `sudo`. The dev servers listen on `localhost` only (Docker ports are bound to `127.0.0.1`), stop with Ctrl-C,
and nothing keeps running afterwards.

| What | Where |
| --- | --- |
| Python packages | `.venv/` (in this folder) |
| Node packages | `frontend/node_modules/` (in this folder) |
| Databases | `.data/` (in this folder): `stillhot.db` for dev, `e2e/` for the end-to-end tests |
| Download caches | The tools' usual shared caches: pip (`~/Library/Caches/pip`), npm (`~/.npm`), Playwright's test browser (`~/Library/Caches/ms-playwright`, only if you run `make e2e`) |

To remove the project, delete the folder (run `docker compose down -v` first if you used Docker). The shared caches
only hold downloaded packages. `pip cache purge`, `npm cache clean --force` and `npx playwright uninstall` clear them.

Other targets: `make enclosure` (regenerate STL/STEP), `make vectors`, `make firmware-sync`, `make openapi`,
`make api-types`, `make wiring`, `make bom`.

## Honesty labels

| Simulated | Kitchen physics and sensor readings in the simulator; virtual devices; the signal meter in setup. Labelled "Simulated" in the UI. |
| --- | --- |
| Estimated | Every BOM price (CAD, Nov 2026, not quotes), every detection threshold, the power budget, every economics number ("directional estimate"). |
| Stubbed | SMS (logs only, interface ready). Email prints to the console unless a dev SMTP server is set. Web Push is real once VAPID keys are set (`make vapid` prints a pair for `.env`). |
| Not claimed | Any certification (see the roadmap). That StillHot catches everything. |

## Known limitations

See `shared/detection/README.md` (pets that linger, the single-pixel field of view, oven not monitored, cooling
then plateau, stuck PIR). `docker-compose.yml` was written for the stack but couldn't be run on the machine this was
built on (no Docker). Local mode was used and tested instead. To reset the local database, delete `.data/stillhot.db`.

## License

[MIT](LICENSE). This covers the code and the hardware files in this repository (BOM, wiring, schematic and
enclosure). The license's "as is" terms also apply to the hardware design: StillHot is a reminder, not a certified
safety device.
