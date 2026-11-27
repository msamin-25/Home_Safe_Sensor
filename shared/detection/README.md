# StillHot detection algorithm — specification

`stillhot_detect.py` is the **single source of truth**. The firmware copy
(`firmware/lib/stillhot_detect.py`) is generated from it, the backend imports it,
and the TypeScript port (`frontend/src/detection/detector.ts`) mirrors it formula for
formula. All three must pass every golden vector in [`../vectors`](../vectors).

> **Every threshold below is a starting estimate**, chosen from first principles
> and simple physics. None has been validated with field data yet. The plan is to
> tune them with labelled "false alarm" / "real" feedback collected by the backend
> (see `backend/app/services/escalation.py`, `Feedback` model). StillHot is a
> reminder, not a certified safety device.

## Inputs (one sample every ~10 s)

| Field | Type | Meaning |
| --- | --- | --- |
| `t` | int seconds | Monotonic timestamp. The algorithm uses time, never sample counts, so jitter and dropped samples are tolerated. |
| `surface_c` | float \| null | IR object temperature: the FOV-weighted *effective* temperature of what the sensor sees. |
| `ambient_c` | float \| null | Sensor die / air temperature near the device. |
| `presence` | bool | Did the PIR see motion during this sample period? (Firmware latches edges between samples.) |
| `button` | bool, optional | The physical "I'm here" button was pressed. Counts as confirmed presence. |
| `link_up` | bool, optional (default true) | Network link state. |
| `command` | string, optional | `acknowledge` / `calling` / `false_alarm` from a family member. |

## Outputs (per step)

`state` (reported), `inner` (hazard state), `hot`, `cooling`, `slope` (°C/min),
`absent_s`, `events[]`, `actions[]`, `next_step` (countdown for UIs).

Actions: `local_alert_start`, `local_alert_stop`, `notify_primary`, `notify_all`,
`notify_sms`, `notify_resolved {by}`, `notify_fault {urgent}`, `deliver_queued {count}`.
Family-facing actions emitted while the link is down carry `queued: true`.

Events: `state_changed`, `alert_resolved {by: presence|button|cooling}`,
`acknowledged {kind}`, `rearmed`, `presence_ignored {blip_t}`, `high_heat`,
`sensor_fault`, `sensor_recovered`, `link_lost`, `link_restored`,
`command_ignored`, `command_rejected`.

## States

| State | Meaning | Shown to family as |
| --- | --- | --- |
| `IDLE` | Cooktop not hot. | Idle |
| `HEATING` | Hot, but for less than `HEAT_CONFIRM_S`. | Cooking |
| `COOKING_ATTENDED` | Hot, someone seen within `PRESENCE_HOLD_S`. | Cooking |
| `UNATTENDED_HOT` | Hot, not cooling, nobody seen for ≥ `PRESENCE_HOLD_S`. The absence clock is running. | Cooking |
| `LOCAL_ALERT` | Nobody seen for ≥ `T_ABSENT_S`. The device chimes. This is **T**. | Attention |
| `FAMILY_ALERT` | The ladder has reached family members. | Attention |
| `ACKNOWLEDGED` | A family member acknowledged; the ladder is paused. | Attention (acknowledged) |
| `COOLING` | Sustained negative slope. Never alerts. | Cooling |
| `SENSOR_FAULT` | IR reading invalid for ≥ `FAULT_CONFIRM_S`. Overlay state. | Needs a check |
| `OFFLINE` | Link down ≥ `OFFLINE_AFTER_S` while the inner state is calm. Overlay state. | Offline |

### Transition rules (evaluated in this order each step)

1. **Command.** `acknowledge`/`calling`/`false_alarm` in `LOCAL_ALERT`/`FAMILY_ALERT` →
   `ACKNOWLEDGED`. A false alarm stops the chime; a real acknowledgement keeps it
   (so the parent understands why the phone is ringing). Elsewhere: `command_ignored`.
2. **Link.** Down → start a timer; after `OFFLINE_AFTER_S` emit `link_lost`. Up →
   `link_restored`, and if anything was queued, `deliver_queued`.
3. **Presence.** A PIR hit is *confirmed* only if another hit happened within
   `PRESENCE_CONFIRM_WINDOW_S`. The button is always confirmed. An unconfirmed blip
   that expires while unattended/alerting is logged as `presence_ignored`.
4. **Validity.** Invalid reading (null, NaN, bool, out of the MLX90614 range) for
   `FAULT_CONFIRM_S` → `SENSOR_FAULT`: the chime stops, the family is told
   (`urgent: true` if an alert episode was open), the hazard state resets. Recovery
   needs `FAULT_RECOVER_S` of valid readings, then evaluation restarts from `IDLE`.
   A single bad reading never delays the escalation ladder.
5. **Hot.** `hot = delta ≥ HOT_DELTA_C or surface ≥ HOT_ABS_C`; once hot, it stays
   hot until `delta < HOT_EXIT_DELTA_C and surface < HOT_EXIT_ABS_C`.
6. **Cooling.** Least-squares slope over the last `COOLING_WINDOW_S` (needs at least
   `COOLING_MIN_SPAN_S` of history). Enter at slope ≤ `COOLING_ENTER_SLOPE` **and**
   drop from the window peak ≥ `COOLING_MIN_DROP_C`; stay while slope ≤
   `COOLING_EXIT_SLOPE`.
7. **Not hot** → `IDLE` (an open alert resolves `by: cooling`).
8. `IDLE` + hot → `HEATING`. After `HEAT_CONFIRM_S`: `COOLING` if cooling, else
   **hot evaluation**.
9. Cooling in any hot state → `COOLING` (an open alert resolves `by: cooling`).
10. `ACKNOWLEDGED`: confirmed presence resolves it; otherwise after `ACK_REARM_S`
    (`FALSE_ALARM_REARM_S` for a false alarm) it **re-arms** to `LOCAL_ALERT` and the
    ladder restarts. An acknowledgement never silences StillHot forever.
11. **Hot evaluation** (hot, confirmed, not cooling):
    * In an alert: confirmed presence resolves it (`by: presence|button`);
      otherwise the ladder advances.
    * `absent < PRESENCE_HOLD_S` → `COOKING_ATTENDED`
    * `absent < limit` → `UNATTENDED_HOT` (limit = `T_ABSENT_S`, or `HIGH_HEAT_ABSENT_S`
      when `surface ≥ HIGH_HEAT_C`)
    * otherwise → `LOCAL_ALERT` (**T**).

**Escalation ladder** (relative to T): chime at T+0 → `notify_primary` at
T+`LOCAL_GRACE_S` → `notify_all` at T+`ALL_RECIPIENTS_S` → `notify_sms` at
T+`SMS_FALLBACK_S` (alert plan only).

**Reported state** = `SENSOR_FAULT` if faulted, else `OFFLINE` if offline and the inner
state is calm, else the inner state. During an alert the alert is always shown,
because the local chime works without a network (ADR 0003).

## Thresholds and rationale

| Constant | Default | Why this value (estimate) |
| --- | --- | --- |
| `SAMPLE_PERIOD_S` | 10 | Fast enough that a 3-minute grace period has 18 samples. Slow enough for a battery-friendly duty cycle (see `hardware/schematic.md`). |
| `HOT_DELTA_C` | 25 °C | The single-pixel reading is a radiance-weighted average over a ~41 cm circle (35° FOV at 65 cm). A 100 °C pot filling ~25 % of that circle reads roughly 45 °C, i.e. +23–25 °C over a 22 °C room. +25 °C is the brief's starting point. Below it, sunlight and warm dishes become false-alarm risks. |
| `HOT_ABS_C` | 55 °C | Above a busy stove the sensor's own ambient reading can climb to 35–45 °C, which shrinks the delta. An absolute floor still catches a hot cooktop then. |
| `HOT_EXIT_DELTA_C` / `HOT_EXIT_ABS_C` | 18 / 48 °C | 7 °C of hysteresis stops a cooling pan near the threshold from flapping between hot and not hot. |
| `HEAT_CONFIRM_S` | 30 s | Filters someone carrying a hot kettle or tray through the field of view. |
| `COOLING_WINDOW_S` | 120 s | Long enough that ±0.5 °C noise can't fake a slope (noise-only slope stays under ±0.6 °C/min). Short enough to recognise "burner off" within ~20 s of the drop becoming obvious (vectors 01, 06, 07). |
| `COOLING_MIN_SPAN_S` | 60 s | No slope from fewer than 7 samples. |
| `COOLING_ENTER_SLOPE` | −1.0 °C/min | A cooling glass-top (τ ≈ 10 min) still falls at more than −1.8 °C/min when it reaches the hot exit threshold, so it stays "cooling" all the way down (vector 07). |
| `COOLING_EXIT_SLOPE` | −0.3 °C/min | Hysteresis. A burner turned *down* (not off) levels off and crosses this line, so StillHot re-evaluates and alerts if nobody is around (vectors 12, 14). |
| `COOLING_MIN_DROP_C` | 3 °C | A slope without a real drop is noise. |
| `PRESENCE_CONFIRM_WINDOW_S` | 30 s | A person working at a stove triggers the PIR repeatedly. A pet passing usually triggers it once. |
| `PRESENCE_HOLD_S` | 90 s | PIR sees *motion*. Someone reading a recipe can be still for a minute. |
| `T_ABSENT_S` | 300 s | The brief's default of 5 minutes. |
| `HIGH_HEAT_C` / `HIGH_HEAT_ABSENT_S` | 230 °C / 120 s | Common cooking oils start to smoke at roughly 200–230 °C, so empty or oiled pans on high deserve a shorter wait (vector 15). |
| `LOCAL_GRACE_S` | 180 s | The brief's default. Gives the parent 3 minutes to respond to the chime (or press "I'm here") before anyone's phone buzzes (vector 09). |
| `ALL_RECIPIENTS_S` / `SMS_FALLBACK_S` | 300 / 480 s | Brief's ladder. SMS is an alert-plan feature (`SMS_FALLBACK_ENABLED`). |
| `ACK_REARM_S` | 900 s | An acknowledgement means "I'm handling it", not "stop watching". |
| `FALSE_ALARM_REARM_S` | 1800 s | Longer, because the family said it's intentional. Still re-checks, because the family might be wrong. |
| `FAULT_CONFIRM_S` / `FAULT_RECOVER_S` | 30 / 30 s | Ignore single I²C glitches, but tell the family within a minute that StillHot can't see. |
| `SURFACE_MIN/MAX_C` | −40 / 380 °C | The MLX90614 object range is about −70 to 382 °C. Drivers often return 1037.55 °C on error. |
| `OFFLINE_AFTER_S` | 60 s | Router blips under a minute aren't worth surfacing. |

## Known limitations (honest list)

* **Pets.** A pet that lingers in the PIR zone (two or more hits within 30 s) is
  indistinguishable from a person and will hold off or resolve an alert. Mounting
  the PIR lens to look at counter height, not the floor, reduces this but doesn't
  remove it. Vector 13 covers the *passing* case only.
* **Single pixel.** The reading is an average over the field of view. A small pan on
  a burner at the edge of the cone reads low; shiny stainless pots (low emissivity)
  read far below their real temperature. Setup asks the user to aim at the burners
  they use most, and checks the signal.
* **Oven.** StillHot watches the cooktop, not the oven interior (vector 05).
* **Cooling then plateau.** A big drop followed by a plateau (one of two burners
  turned off) delays the alert by the length of the cooling phase. The absence clock
  keeps running, so the alert fires as soon as the plateau is recognised (vector 14).
* **Stuck PIR.** A PIR stuck high would mask absence. This isn't detected on-device
  yet. The hardware self-test at boot is listed in the certification roadmap
  (`docs/certification-roadmap.md`).
* **Not a shut-off.** StillHot never controls the stove.
