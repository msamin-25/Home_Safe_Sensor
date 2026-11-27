# Golden vectors

Each `NN-name.json` file is a fictional, illustrative sensor trace plus the
expected behaviour of the detector. **Not field data.**

```jsonc
{
  "schema": "stillhot.vector/1",
  "id": "04-walked-away-and-left",
  "config": { "SMS_FALLBACK_ENABLED": true },   // overrides of DEFAULTS
  "samples": [ { "t": 0, "surface_c": 22.0, "ambient_c": 22.0, "presence": true, "command": "acknowledge"? , "button": true?, "link_up": false? } ],
  "expect": {
    "states":  [[0, "IDLE"], [130, "HEATING"], ...],          // reported-state changes
    "actions": [{ "t": 710, "type": "local_alert_start" }, ...],
    "events":  [{ "t": 1510, "type": "alert_resolved", "by": "presence" }, ...]  // excludes state_changed
  },
  "world": [ ... ],   // kitchen keyframes for the simulator's illustration
  "story": [ ... ]    // captions for guided stories in the simulator
}
```

Comparison is **exact** (lists and every key), in all three implementations:

| Implementation | Test |
| --- | --- |
| Reference (`shared/detection`) | `pytest shared/tests` |
| Firmware copy (`firmware/lib`) | `pytest firmware/tests` |
| TypeScript port (`frontend/src/detection`) | `npm --prefix frontend run test -- detection` |

## How the expectations were written

`build_vectors.py` builds each trace from explicit segments (ramps, exponential
decays, steps) and declares the expected states/actions/events **by hand from the
rules in `shared/detection/README.md`**. The derivation of each non-obvious timestamp
is written as a comment above the scenario. They are not snapshots of the
implementation.

Two kinds of timestamps were checked with small independent scripts that only apply
the spec's formulas to the trace. The detector is never imported:

1. **Hot entry/exit crossings** (`delta ≥ 25 or surface ≥ 55` / `delta < 18 and
   surface < 48`) for every vector.
2. **Cooling exit** for the "turned down, not off" vectors (12, 14): the first `t` at
   which the least-squares slope over `[t−120, t]` rises above −0.3 °C/min.

Rounding traces to 0.1 °C can produce slopes that land *exactly* on a threshold. In
those cases the scenario was adjusted, not the code, so every vector's decision
has a margin far above floating-point error. Example: vector 12 originally used
τ = 150 s and its exit slope was −0.2999999999999993. It now uses τ = 155 s, where
the exit slope is −0.293 and the previous sample is −0.320.

Regenerate with `python shared/vectors/build_vectors.py` (or `make vectors`).

| # | Scenario | Key expectation |
| --- | --- | --- |
| 01 | Normal cooking | Cooling detected 20 s after burner off → no alert |
| 02 | Simmer while present | 30 min, sparse PIR, ±0.5 °C noise → no alert |
| 03 | Walked away, back at 4 min | `UNATTENDED_HOT` then back to attended → no alert |
| 04 | Walked away and left | Full ladder incl. SMS, acknowledge, neighbour resolves |
| 05 | Oven door open | Warm plume never counts as hot → idle throughout |
| 06 | Boiled pot removed | Step drop → cooling → no alert |
| 07 | Stove cooling naturally | 20 min absent while a glass-top cools → no alert |
| 08 | Induction, pan removed | Reading drops to warm glass → cooling → idle |
| 09 | PIR dropout | Sparse PIR tolerated; long stillness → chime → "I'm here" button resolves before family |
| 10 | Sensor fault | Single glitch ignored; null and saturated reads → fault + recovery |
| 11 | Wi-Fi loss during alert | Family steps queued, delivered on reconnect; OFFLINE only when calm |
| 12 | Overnight warmer | Turned down, not off → cooling, plateau → alert, "I'm calling" |
| 13 | Pet passing | Single blips ignored and logged; alert on schedule |
| 14 | Two burners | Partial drop, plateau → alert |
| 15 | Fast-heating oil | > 230 °C → 2-minute wait instead of 5 |
| 16 | False alarm feedback | Chime stops; re-arms after 30 min |
| 17 | Acknowledged, then cooled | Re-arms after 15 min; resolved by cooling |
| 18 | Sensor fault during alert | Urgent fault notice, recovery, alert restarts |
