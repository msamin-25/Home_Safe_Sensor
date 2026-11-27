# StillHot — Architecture

> StillHot is a **reminder, not a certified safety device**. It does not turn off the stove,
> has no camera and no microphone, and cannot guarantee that a stove left on will be noticed.

## 1. System overview

```mermaid
flowchart LR
  subgraph Home["Parent's kitchen"]
    IR["MLX90614 IR sensor<br/>(single pixel, 35° FOV)"] --> MCU
    PIR["PIR motion sensor"] --> MCU
    BTN["'I'm here' button"] --> MCU
    MCU["ESP32-C3<br/>MicroPython firmware<br/>runs shared detector"] --> BUZ["Buzzer + LED<br/>(local chime)"]
  end

  MCU -- "MQTT over Wi-Fi<br/>(or LTE-M on alert plan)" --> MQ[("Mosquitto<br/>MQTT broker")]
  MCU -. "HTTPS ingest fallback" .-> API

  subgraph Cloud["StillHot backend (FastAPI)"]
    MQ --> ING["mqtt_ingest<br/>schema-validated"]
    ING --> SVC["services<br/>events · alerts · escalation"]
    API["REST API<br/>(OpenAPI)"] --> SVC
    SIM["Device simulator<br/>virtual devices run the<br/>same shared detector"] --> SVC
    SVC --> DB[("Postgres<br/>SQLite in tests")]
    SVC --> OUT["Delivery outbox<br/>idempotent jobs"]
    OUT --> NP["Web Push"]
    OUT --> NE["Email (SMTP / console)"]
    OUT --> NS["SMS adapter (stub)"]
    SVC --> WS["WebSocket<br/>/ws/households/{id}"]
  end

  subgraph Web["React web app"]
    KS["Kitchen Simulator<br/>(TS detector, offline)"]
    J["Journey explorer"]
    D["Caregiver dashboard"]
    SU["Setup wizard"]
    HW["Hardware explorer"]
    EC["Economics calculator"]
  end

  WS --> D
  WS --> KS
  API --> D
  API --> SU
  NP --> Phone["Family phones"]
```

### Single source of truth for detection

```mermaid
flowchart TB
  REF["shared/detection/stillhot_detect.py<br/>(reference, pure Python, MicroPython subset)"]
  REF -- "copied by scripts/sync_firmware.py<br/>(never edited in place)" --> FW["firmware/lib/stillhot_detect.py"]
  REF -- "imported" --> BE["backend/app/services/detection.py"]
  REF -- "hand-ported, same formulas" --> TS["frontend/src/detection/detector.ts"]
  V["shared/vectors/*.json<br/>golden vectors"] --> T1["pytest (reference)"]
  V --> T2["pytest (firmware copy)"]
  V --> T3["vitest (TS port)"]
  T1 & T2 & T3 --> CI["CI parity job"]
```

## 2. Detection state machine

Full specification and threshold rationale: [`shared/detection/README.md`](../shared/detection/README.md).

```mermaid
stateDiagram-v2
  [*] --> IDLE
  IDLE --> HEATING: surface hot
  HEATING --> IDLE: heat not sustained
  HEATING --> COOKING_ATTENDED: hot ≥ 30 s, person seen
  HEATING --> UNATTENDED_HOT: hot ≥ 30 s, nobody seen ≥ 90 s
  COOKING_ATTENDED --> UNATTENDED_HOT: nobody seen ≥ 90 s
  UNATTENDED_HOT --> COOKING_ATTENDED: person returns
  UNATTENDED_HOT --> LOCAL_ALERT: nobody seen ≥ 5 min (2 min above 230 °C)
  LOCAL_ALERT --> FAMILY_ALERT: T + 3 min → primary
  note right of FAMILY_ALERT
    T + 5 min → all recipients
    T + 8 min → SMS (alert plan)
  end note
  LOCAL_ALERT --> ACKNOWLEDGED: family taps Acknowledge / I'm calling / False alarm
  FAMILY_ALERT --> ACKNOWLEDGED: family taps Acknowledge / I'm calling / False alarm
  ACKNOWLEDGED --> LOCAL_ALERT: still hot & nobody seen after 15 min (30 min for false alarm)
  LOCAL_ALERT --> COOKING_ATTENDED: person returns / button (resolved)
  FAMILY_ALERT --> COOKING_ATTENDED: person returns / button (resolved)
  ACKNOWLEDGED --> COOKING_ATTENDED: person returns (resolved)
  COOKING_ATTENDED --> COOLING: sustained negative slope
  UNATTENDED_HOT --> COOLING: sustained negative slope
  LOCAL_ALERT --> COOLING: cooling (resolved)
  FAMILY_ALERT --> COOLING: cooling (resolved)
  ACKNOWLEDGED --> COOLING: cooling (resolved)
  COOLING --> IDLE: no longer hot
  COOLING --> COOKING_ATTENDED: plateau, still hot
  COOLING --> UNATTENDED_HOT: plateau, still hot, nobody seen
  COOLING --> LOCAL_ALERT: plateau, still hot, nobody seen ≥ 5 min
  state "SENSOR_FAULT (overrides all)" as SENSOR_FAULT
  state "OFFLINE (shown when link is down and nothing urgent is happening)" as OFFLINE
```

`SENSOR_FAULT` and `OFFLINE` are *overlay* states: the detector keeps an inner hazard
state, and the reported state is `SENSOR_FAULT` if the IR reading is invalid for 30 s,
else `OFFLINE` if the network link has been down 60 s **and** the inner state is calm
(IDLE / HEATING / COOKING_ATTENDED / COOLING). During an alert the alert state is
always shown, because the local chime keeps working without a network.

## 3. Alert flow ("walked away and left")

```mermaid
sequenceDiagram
  autonumber
  participant S as Sensor (device)
  participant B as Backend
  participant O as Delivery outbox
  participant P as Primary (Amina)
  participant A as All recipients
  S->>S: hot, nobody seen 5 min → LOCAL_ALERT (chime)
  S->>B: event local_alert_start (alert opened)
  S->>B: T+3 min action notify_primary
  B->>O: Delivery(alert, step=primary, member) — unique dedupe key
  O->>P: Web Push "Dad's stove has been hot for 8 minutes…"
  S->>B: T+5 min action notify_all
  B->>O: Delivery × recipients (skips quiet hours rules applied)
  O->>A: push / email
  P->>B: POST /alerts/{id}/acknowledge (kind=calling)
  B->>S: MQTT command acknowledge
  B->>O: cancel pending deliveries for this alert
  S->>B: presence returned → alert_resolved(by=presence)
  B->>O: Delivery(step=resolved) to everyone already notified
```

**Who decides what** (ADR 0004): the device's detector decides *when* each ladder step
fires (it works offline and is covered by golden vectors). The backend decides *who* and
*how* (recipients, order, quiet hours, channels, plan features), persists every delivery
as an idempotent job, and runs a watchdog that escalates if a device goes silent during
an alert.

## 4. Data model

```mermaid
erDiagram
  USER ||--o{ MEMBER : "is"
  HOUSEHOLD ||--o{ MEMBER : has
  HOUSEHOLD ||--o{ DEVICE : has
  HOUSEHOLD ||--o{ EVENT : timeline
  HOUSEHOLD ||--o| CONSENT : records
  DEVICE ||--o{ TELEMETRY : "raw (7-day retention)"
  DEVICE ||--o{ EVENT : emits
  DEVICE ||--o{ ALERT : opens
  ALERT ||--o{ DELIVERY : "outbox jobs"
  ALERT ||--o| FEEDBACK : "labelled data"
  MEMBER ||--o{ DELIVERY : receives
  MEMBER ||--o{ PUSH_SUBSCRIPTION : has

  USER { int id string email string name string password_hash }
  HOUSEHOLD { int id string name string timezone string plan }
  MEMBER { int id int household_id int user_id string role int escalation_order string quiet_start string quiet_end bool receives_alerts bool weekly_summary }
  DEVICE { int id int household_id string name string token_hash string claim_hash string connectivity string state bool simulated datetime last_seen_at }
  TELEMETRY { int id int device_id datetime ts float surface_c float ambient_c bool presence }
  EVENT { int id int household_id int device_id datetime ts string kind string text json data }
  ALERT { int id int device_id string status datetime opened_at string resolved_by string ack_kind }
  DELIVERY { int id int alert_id int member_id string step string channel string status string dedupe_key datetime due_at }
  FEEDBACK { int id int alert_id string label json trace }
  CONSENT { int id int household_id string parent_name datetime consented_at string method }
  PUSH_SUBSCRIPTION { int id int member_id string endpoint string p256dh string auth }
```

## 5. MQTT topics

| Topic | Direction | Schema |
| --- | --- | --- |
| `stillhot/{device_id}/telemetry` | device → cloud | `shared/schemas/telemetry.schema.json` |
| `stillhot/{device_id}/event` | device → cloud | `shared/schemas/event.schema.json` |
| `stillhot/{device_id}/status` | device → cloud (retained, LWT) | `shared/schemas/status.schema.json` |
| `stillhot/{device_id}/command` | cloud → device | `shared/schemas/command.schema.json` |

## 6. ADRs

| # | Decision |
| --- | --- |
| [0001](adr/0001-monorepo.md) | One monorepo for hardware, firmware, backend, frontend and docs |
| [0002](adr/0002-detection-single-source.md) | Detection is one pure-Python reference, copied to firmware and ported to TS, all gated by golden vectors |
| [0003](adr/0003-overlay-states.md) | `SENSOR_FAULT` / `OFFLINE` are overlay states over an inner hazard state |
| [0004](adr/0004-device-decides-when-backend-decides-who.md) | Device decides *when* to escalate, backend decides *who/how*; outbox for idempotency |
| [0005](adr/0005-local-dev-without-docker.md) | `make dev` uses Docker when present, otherwise a local SQLite + HTTP-ingest mode |
| [0006](adr/0006-browser-as-virtual-sensor.md) | In backend mode the browser's kitchen model acts as the virtual sensor; the backend runs detection |
| [0007](adr/0007-committed-cad-exports.md) | Generated STL files are copied into the frontend so a fresh clone works without CadQuery |
| [0008](adr/0008-quiet-hours-policy.md) | Quiet hours defer non-urgent messages and skip the primary step, never the all-recipients step |
| [0009](adr/0009-wording-and-liability.md) | Wording rules: reminder not safety device; banned words; always a next action |
| [0010](adr/0010-static-online-demo.md) | The static online demo (e.g. Vercel) replays a recording of the real backend in the browser; no API requests leave the browser |
