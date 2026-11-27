"""Build the StillHot golden vectors.

Each scenario describes a kitchen story as piecewise sensor curves plus the
expected detector behaviour. The expected states/actions/events below were
derived by hand from the rules in ``shared/detection/README.md`` (the derivation
for each non-obvious timestamp is noted inline) — they are *not* snapshots of
the implementation. All three implementations (reference, firmware copy, TS
port) are tested against the JSON files this script writes.

Run:  python shared/vectors/build_vectors.py
All sensor values are illustrative, fictional traces — not field recordings.
"""

import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
PERIOD = 10


# --------------------------------------------------------------- curve DSL
def const(v):
    return ("const", v)


def ramp(v0, v1, t0, t1):
    return ("ramp", v0, v1, t0, t1)


def decay(v0, target, tau, t0):
    return ("decay", v0, target, tau, t0)


def null():
    return ("null",)


def value_at(segments, t):
    """segments: list of (t_start, curve). Last segment with t_start <= t wins."""
    seg = None
    for start, curve in segments:
        if start <= t:
            seg = curve
    kind = seg[0]
    if kind == "const":
        return seg[1]
    if kind == "null":
        return None
    if kind == "ramp":
        _, v0, v1, t0, t1 = seg
        if t >= t1:
            return v1
        return v0 + (v1 - v0) * (t - t0) / (t1 - t0)
    if kind == "decay":
        _, v0, target, tau, t0 = seg
        return target + (v0 - target) * math.exp(-(t - t0) / tau)
    raise ValueError(kind)


class Lcg:
    """Tiny deterministic noise source (no dependence on random module)."""

    def __init__(self, seed):
        self.state = seed & 0xFFFFFFFF

    def uniform(self, amp):
        self.state = (1664525 * self.state + 1013904223) & 0xFFFFFFFF
        return (self.state / 0xFFFFFFFF * 2.0 - 1.0) * amp


def busy(a, b):
    """PIR hit on every sample in [a, b)."""
    return set(range(a, b, PERIOD))


def pairs(times):
    """Two consecutive hits starting at each time (a person moving briefly)."""
    out = set()
    for t in times:
        out.add(t)
        out.add(t + PERIOD)
    return out


def build_samples(duration, surface, ambient, hits, noise=None, extra=None):
    """noise: (seed, amp, [(t_from, t_to), ...]) applied to surface only."""
    rng = Lcg(noise[0]) if noise else None
    samples = []
    for t in range(0, duration + 1, PERIOD):
        s = value_at(surface, t)
        a = value_at(ambient, t)
        if s is not None and rng is not None:
            n = rng.uniform(noise[1])
            for lo, hi in noise[2]:
                if lo <= t < hi:
                    s = s + n
        sample = {
            "t": t,
            "surface_c": None if s is None else round(s, 1),
            "ambient_c": None if a is None else round(a, 1),
            "presence": t in hits,
        }
        if extra and t in extra:
            sample.update(extra[t])
        samples.append(sample)
    return samples


AMB = [(0, const(22.0))]

# ---------------------------------------------------------------- scenarios
SCENARIOS = []


def scenario(**kw):
    SCENARIOS.append(kw)


# S01 -------------------------------------------------------------------
# Ramp 22→120 over 60..240 s (0.5444 °C/s): first sample ≥ 47 °C is t=110
# (49.2). Confirmed at 140. Burner off at 900 (τ=300): slope at 910 is
# -0.63 °C/min, at 920 -1.78 → COOLING@920. Not hot once < 40 °C: t=1410.
scenario(
    id="01-normal-cooking",
    title="Normal cooking",
    stove="glass",
    summary="Yusuf fries eggs, turns the burner off and leaves. Cooling is detected, so nothing alerts.",
    config={},
    samples=build_samples(
        1500,
        [(0, const(22.0)), (60, ramp(22, 120, 60, 240)), (900, decay(120, 22, 300, 900))],
        AMB,
        busy(30, 960),
    ),
    world=[
        {"t": 0, "person": "out", "burners": [0, 0, 0, 0], "pots": [False, False, False, False]},
        {"t": 30, "person": "in"},
        {"t": 60, "burners": [6, 0, 0, 0], "pots": [True, False, False, False]},
        {"t": 900, "burners": [0, 0, 0, 0]},
        {"t": 960, "person": "out"},
    ],
    story=[
        {"t": 0, "text": "Evening. Yusuf comes into the kitchen to make eggs."},
        {"t": 110, "text": "The sensor sees the pan warming up."},
        {"t": 140, "text": "Hot and someone's here: StillHot just keeps watch quietly."},
        {"t": 900, "text": "He turns the burner off."},
        {"t": 920, "text": "The temperature is falling steadily, so StillHot knows it's cooling."},
        {"t": 960, "text": "He leaves to eat. No alert: a cooling stove is not a problem."},
        {"t": 1410, "text": "Back to idle."},
    ],
    expect={
        "states": [[0, "IDLE"], [110, "HEATING"], [140, "COOKING_ATTENDED"], [920, "COOLING"], [1410, "IDLE"]],
        "actions": [],
        "events": [],
    },
)

# S02 -------------------------------------------------------------------
# Ramp 22→75 over 60..360 (0.17667 °C/s): t=210 is first ≥ 47 (48.5).
# Presence: pairs every 80 s from 20 → confirmed at 30, 110, 190, 270, ...
# Max absence 70 s < 90 s hold. Simmer noise ±0.5 °C never looks like cooling.
scenario(
    id="02-simmer-while-present",
    title="Simmer while present",
    stove="gas",
    summary="A pot simmers for half an hour while Yusuf potters around the kitchen. No alerts.",
    config={},
    samples=build_samples(
        1800,
        [(0, const(22.0)), (60, ramp(22, 75, 60, 360))],
        AMB,
        pairs(range(20, 1800, 80)),
        noise=(2, 0.5, [(360, 1801)]),
    ),
    world=[
        {"t": 0, "person": "in", "burners": [0, 0, 0, 0], "pots": [False, True, False, False]},
        {"t": 60, "burners": [0, 3, 0, 0]},
    ],
    story=[
        {"t": 0, "text": "Yusuf puts on a pot of soup to simmer."},
        {"t": 240, "text": "Hot, and he's moving around the kitchen: cooking, attended."},
        {"t": 600, "text": "Motion sensors only notice movement. Short still moments are normal, so StillHot waits 90 seconds before assuming no one is there."},
        {"t": 1500, "text": "Thirty minutes of simmering, zero alerts. That's the goal."},
    ],
    expect={
        "states": [[0, "IDLE"], [210, "HEATING"], [240, "COOKING_ATTENDED"]],
        "actions": [],
        "events": [],
    },
)

# S03 -------------------------------------------------------------------
# Ramp 22→150 over 60..240 (0.7111 °C/s): t=100 first ≥ 47 (50.4).
# Last presence 590 → UNATTENDED_HOT at 680 (absent 90). Back at 830:
# first hit unconfirmed, 840 confirms (absent would be 250 < 300) → attended.
# Off at 1200 (τ=300): COOLING@1220, not hot at 1790.
scenario(
    id="03-walked-away-back-4min",
    title="Walked away, came back at 4 minutes",
    stove="coil",
    summary="Yusuf steps out to answer the phone and is back within 4 minutes. No alert, no one bothered.",
    config={},
    samples=build_samples(
        1900,
        [(0, const(22.0)), (60, ramp(22, 150, 60, 240)), (1200, decay(150, 22, 300, 1200))],
        AMB,
        busy(0, 600) | busy(830, 1260),
    ),
    world=[
        {"t": 0, "person": "in", "burners": [0, 0, 0, 0], "pots": [False, False, True, False]},
        {"t": 60, "burners": [0, 0, 7, 0]},
        {"t": 600, "person": "out"},
        {"t": 830, "person": "in"},
        {"t": 1200, "burners": [0, 0, 0, 0]},
        {"t": 1260, "person": "out"},
    ],
    story=[
        {"t": 0, "text": "Yusuf starts frying onions."},
        {"t": 600, "text": "The phone rings in the living room. He steps out."},
        {"t": 680, "text": "No one seen for 90 seconds: StillHot starts counting, but stays quiet."},
        {"t": 840, "text": "He's back after 4 minutes, before the 5-minute mark. No beep, no alert."},
        {"t": 1200, "text": "He turns the burner off."},
        {"t": 1790, "text": "Cooled down. Idle."},
    ],
    expect={
        "states": [
            [0, "IDLE"], [100, "HEATING"], [130, "COOKING_ATTENDED"], [680, "UNATTENDED_HOT"],
            [840, "COOKING_ATTENDED"], [1220, "COOLING"], [1790, "IDLE"],
        ],
        "actions": [],
        "events": [],
    },
)

# S04 -------------------------------------------------------------------
# Ramp 22→110 over 60..300 (0.36667 °C/s): t=130 first ≥ 47 (47.7).
# Last presence 410 → UNATTENDED_HOT@500, LOCAL_ALERT@710 (T), primary@890
# (T+180), all@1010 (T+300), SMS@1190 (T+480, plan enabled). Ack@1250.
# Neighbour arrives 1500, confirmed 1510 → resolved by presence.
# Burner off 1550 (τ=300): COOLING@1570, not hot (<40) at 2030.
scenario(
    id="04-walked-away-and-left",
    title="Walked away and left",
    stove="glass",
    summary="Yusuf leaves for the pharmacy with soup on the stove. StillHot chimes, then tells Amina, then everyone.",
    config={"SMS_FALLBACK_ENABLED": True},
    samples=build_samples(
        2100,
        [(0, const(22.0)), (60, ramp(22, 110, 60, 300)), (1550, decay(110, 22, 300, 1550))],
        AMB,
        busy(0, 420) | busy(1500, 1560),
        extra={1250: {"command": "acknowledge"}},
    ),
    world=[
        {"t": 0, "person": "in", "burners": [0, 0, 0, 0], "pots": [True, False, False, False]},
        {"t": 60, "burners": [5, 0, 0, 0]},
        {"t": 420, "person": "out"},
        {"t": 1500, "person": "neighbour"},
        {"t": 1550, "burners": [0, 0, 0, 0]},
        {"t": 1560, "person": "out"},
    ],
    story=[
        {"t": 0, "text": "Yusuf warms up soup."},
        {"t": 420, "text": "He remembers his prescription and heads out. The soup is still on."},
        {"t": 500, "text": "No one seen for 90 seconds. StillHot starts counting."},
        {"t": 710, "text": "5 minutes with no one around. The device chimes gently in the kitchen."},
        {"t": 890, "text": "Still no one. Amina's phone gets the first message."},
        {"t": 1010, "text": "Everyone on the alert list is told."},
        {"t": 1190, "text": "SMS backup goes out (alert plan feature)."},
        {"t": 1250, "text": "Amina taps Acknowledge. She calls the neighbour who has a key."},
        {"t": 1510, "text": "The neighbour walks in. The alert closes itself: “resolved, someone is in the kitchen”."},
        {"t": 1550, "text": "The neighbour turns the burner off."},
        {"t": 2030, "text": "Cooled down. Everyone was told it's resolved."},
    ],
    expect={
        "states": [
            [0, "IDLE"], [130, "HEATING"], [160, "COOKING_ATTENDED"], [500, "UNATTENDED_HOT"],
            [710, "LOCAL_ALERT"], [890, "FAMILY_ALERT"], [1250, "ACKNOWLEDGED"],
            [1510, "COOKING_ATTENDED"], [1570, "COOLING"], [2030, "IDLE"],
        ],
        "actions": [
            {"t": 710, "type": "local_alert_start"},
            {"t": 890, "type": "notify_primary"},
            {"t": 1010, "type": "notify_all"},
            {"t": 1190, "type": "notify_sms"},
            {"t": 1510, "type": "local_alert_stop"},
            {"t": 1510, "type": "notify_resolved", "by": "presence"},
        ],
        "events": [
            {"t": 1250, "type": "acknowledged", "kind": "acknowledge"},
            {"t": 1510, "type": "alert_resolved", "by": "presence"},
        ],
    },
)

# S05 -------------------------------------------------------------------
# Oven baking. Cooktop above the vent warms to 30 °C; door opened 600..720
# pushes the reading to 45 °C and ambient to 30 °C. Max delta 17 °C, max
# surface 45 °C: never hot. StillHot watches the cooktop, not the oven.
scenario(
    id="05-oven-door-open",
    title="Oven door open",
    stove="coil",
    summary="A casserole bakes; opening the oven door sends warm air up. The cooktop is not hot, so no alert.",
    config={},
    samples=build_samples(
        1800,
        [(0, ramp(24, 30, 0, 600)), (600, ramp(30, 45, 600, 660)), (660, ramp(45, 30, 660, 780)), (780, const(30.0))],
        [(0, ramp(22, 24, 0, 600)), (600, ramp(24, 30, 600, 660)), (660, ramp(30, 25, 660, 900)), (900, const(25.0))],
        busy(590, 730),
    ),
    world=[
        {"t": 0, "person": "out", "burners": [0, 0, 0, 0], "pots": [False, False, False, False], "oven": "on"},
        {"t": 590, "person": "in"},
        {"t": 600, "oven": "open"},
        {"t": 660, "oven": "on"},
        {"t": 730, "person": "out"},
    ],
    story=[
        {"t": 0, "text": "A casserole is baking. The burners are all off."},
        {"t": 600, "text": "Yusuf opens the oven door to check. A puff of warm air rises."},
        {"t": 660, "text": "The sensor sees warmth, but nowhere near “hot cooktop”. Still idle."},
        {"t": 900, "text": "Note: StillHot watches the cooktop. It doesn't monitor the oven."},
    ],
    expect={"states": [[0, "IDLE"]], "actions": [], "events": []},
)

# S06 -------------------------------------------------------------------
# Ramp 22→95 over 60..360 (0.24333 °C/s): t=170 first ≥ 47 (48.8).
# Pot removed at 910: reading steps to 70 then decays (τ=180). Slope at 910
# is -4.95 °C/min with a 25 °C drop → COOLING@910. Not hot (<40) at 1090.
scenario(
    id="06-boiled-pot-removed",
    title="Boiled pot removed",
    stove="gas",
    summary="Pasta is drained and the burner turned off; the sensor sees the grate cooling. No alert.",
    config={},
    samples=build_samples(
        1300,
        [(0, const(22.0)), (60, ramp(22, 95, 60, 360)), (910, decay(70, 22, 180, 910))],
        AMB,
        busy(0, 920),
    ),
    world=[
        {"t": 0, "person": "in", "burners": [0, 0, 0, 0], "pots": [False, True, False, False]},
        {"t": 60, "burners": [0, 8, 0, 0]},
        {"t": 900, "burners": [0, 0, 0, 0], "pots": [False, False, False, False]},
        {"t": 920, "person": "out"},
    ],
    story=[
        {"t": 0, "text": "Water on for pasta."},
        {"t": 200, "text": "Boiling, Yusuf nearby."},
        {"t": 900, "text": "He drains the pot and turns the burner off."},
        {"t": 910, "text": "A sharp drop: the sensor now sees the cooling grate. StillHot marks it as cooling."},
        {"t": 920, "text": "He leaves with his plate. No alert."},
        {"t": 1090, "text": "Idle."},
    ],
    expect={
        "states": [[0, "IDLE"], [170, "HEATING"], [200, "COOKING_ATTENDED"], [910, "COOLING"], [1090, "IDLE"]],
        "actions": [],
        "events": [],
    },
)

# S07 -------------------------------------------------------------------
# Glass-top retains heat (τ=600). Ramp 22→160 over 60..300 (0.575 °C/s):
# t=110 first ≥ 47 (50.8). Off at 600, leaves at 610 (last presence 600).
# 610: drop 2.3 < 3 → no; 620: slope -1.27, drop 4.5 → COOLING@620.
# Not hot (<40, delta<18) at 1830 (1820 reads 40.1). 20 min absent, no alert.
scenario(
    id="07-stove-cooling-naturally",
    title="Stove cooling naturally",
    stove="glass",
    summary="A glass-top stays warm for 20 minutes after it's switched off. StillHot sees it cooling and stays quiet.",
    config={},
    samples=build_samples(
        1900,
        [(0, const(22.0)), (60, ramp(22, 160, 60, 300)), (600, decay(160, 22, 600, 600))],
        AMB,
        busy(0, 610),
    ),
    world=[
        {"t": 0, "person": "in", "burners": [0, 0, 0, 0], "pots": [False, False, False, True]},
        {"t": 60, "burners": [0, 0, 0, 8]},
        {"t": 600, "burners": [0, 0, 0, 0], "pots": [False, False, False, False]},
        {"t": 610, "person": "out"},
    ],
    story=[
        {"t": 0, "text": "Quick stir-fry on a glass-top."},
        {"t": 600, "text": "Burner off. Yusuf takes his plate to the table."},
        {"t": 620, "text": "Glass-tops stay hot a long time, but the temperature is clearly falling."},
        {"t": 1200, "text": "Ten minutes with no one in the kitchen and still warm. Still no alert, because it's cooling."},
        {"t": 1830, "text": "Idle. This is the #1 false alarm StillHot is designed to avoid."},
    ],
    expect={
        "states": [[0, "IDLE"], [110, "HEATING"], [140, "COOKING_ATTENDED"], [620, "COOLING"], [1830, "IDLE"]],
        "actions": [],
        "events": [],
    },
)

# S08 -------------------------------------------------------------------
# Induction: the sensor reads the pan. Ramp 22→180 over 60..180 (1.3167
# °C/s): t=80 first ≥ 47 (48.3). Pan lifted at 710: the warm glass reads
# 45 (still hot by hysteresis: delta 23 ≥ 18) and slope is -26.7 → COOLING@710.
# Not hot (<40) at 770.
scenario(
    id="08-induction-pan-removed",
    title="Induction with pan removed",
    stove="induction",
    summary="On induction the sensor reads the pan. Lift the pan and the reading drops to the barely-warm glass.",
    config={},
    samples=build_samples(
        900,
        [(0, const(22.0)), (60, ramp(22, 180, 60, 180)), (710, decay(45, 22, 240, 710))],
        AMB,
        busy(0, 720),
    ),
    world=[
        {"t": 0, "person": "in", "burners": [0, 0, 0, 0], "pots": [True, False, False, False]},
        {"t": 60, "burners": [8, 0, 0, 0]},
        {"t": 700, "burners": [0, 0, 0, 0], "pots": [False, False, False, False]},
        {"t": 720, "person": "out"},
    ],
    story=[
        {"t": 0, "text": "Induction cooktop: the glass stays cool, the pan gets hot."},
        {"t": 110, "text": "The sensor reads the pan's heat."},
        {"t": 710, "text": "Pan lifted off. Induction stops heating; the sensor now sees warm glass."},
        {"t": 770, "text": "Idle within a minute."},
    ],
    expect={
        "states": [[0, "IDLE"], [80, "HEATING"], [110, "COOKING_ATTENDED"], [710, "COOLING"], [770, "IDLE"]],
        "actions": [],
        "events": [],
    },
)

# S09 -------------------------------------------------------------------
# Ramp 22→85 over 60..360 (0.21 °C/s): t=180 first ≥ 47 (47.2).
# Busy until 400, then sparse pairs 470/560/650/740 (confirmed 480, 570,
# 660, 750; max absence 80 s < 90). Last presence 750 → UNATTENDED_HOT@840,
# LOCAL_ALERT@1050. "I'm here" button at 1090 resolves before family step.
scenario(
    id="09-pir-dropout",
    title="Motion sensor dropout",
    stove="coil",
    summary="Yusuf sits still reading at the table. The motion sensor loses him, StillHot chimes, he presses “I'm here”.",
    config={},
    samples=build_samples(
        1400,
        [(0, const(22.0)), (60, ramp(22, 85, 60, 360))],
        AMB,
        busy(0, 400) | pairs([470, 560, 650, 740]) | busy(1100, 1400),
        noise=(9, 0.4, [(360, 1401)]),
        extra={1090: {"button": True}},
    ),
    world=[
        {"t": 0, "person": "in", "burners": [0, 0, 0, 0], "pots": [True, False, False, False]},
        {"t": 60, "burners": [3, 0, 0, 0]},
        {"t": 400, "person": "still"},
        {"t": 750, "person": "table"},
        {"t": 1090, "person": "in", "button": True},
    ],
    story=[
        {"t": 0, "text": "A stew on low. Yusuf is in and out of the kitchen."},
        {"t": 400, "text": "He's moving less. The motion sensor catches him only now and then. Gaps under 90 seconds are fine."},
        {"t": 750, "text": "He sits at the kitchen table with the paper, out of the motion sensor's view."},
        {"t": 1050, "text": "5 minutes without motion: a gentle chime from the device."},
        {"t": 1090, "text": "He presses the big “I'm here” button. Resolved. No one in the family was bothered."},
    ],
    expect={
        "states": [
            [0, "IDLE"], [180, "HEATING"], [210, "COOKING_ATTENDED"], [840, "UNATTENDED_HOT"],
            [1050, "LOCAL_ALERT"], [1090, "COOKING_ATTENDED"],
        ],
        "actions": [
            {"t": 1050, "type": "local_alert_start"},
            {"t": 1090, "type": "local_alert_stop"},
        ],
        "events": [{"t": 1090, "type": "alert_resolved", "by": "button"}],
    },
)

# S10 -------------------------------------------------------------------
# Single bad read at 150 is tolerated. Missing reads 300..590 → fault at 330
# (30 s), recovered at 630 (30 s of valid reads from 600). Saturated reads
# (1037.5 °C, a common driver error value) 700..760 → fault at 730, valid from
# 770 → recovered at 800.
_s10_surface = [
    (0, const(22.0)), (150, null()), (160, const(22.0)), (300, null()), (600, const(22.0)),
    (700, const(1037.5)), (770, const(22.0)),
]
scenario(
    id="10-sensor-fault",
    title="Sensor fault",
    stove="glass",
    summary="The IR sensor stops answering, then returns saturated readings. StillHot tells the family it can't see the stove.",
    config={},
    samples=build_samples(900, _s10_surface, AMB, set()),
    world=[{"t": 0, "person": "out", "burners": [0, 0, 0, 0], "pots": [False, False, False, False]}],
    story=[
        {"t": 150, "text": "One missed reading. That happens. StillHot ignores a single blip."},
        {"t": 300, "text": "The sensor stops answering (loose connector, simulated)."},
        {"t": 330, "text": "30 seconds without a valid reading: StillHot reports a sensor problem to the family."},
        {"t": 630, "text": "Readings are back and steady. Recovered."},
        {"t": 700, "text": "Now the sensor returns an impossible value (1037.5 °C, a typical error code)."},
        {"t": 730, "text": "Reported again: “StillHot can't read the stove right now.”"},
        {"t": 800, "text": "Recovered."},
    ],
    expect={
        "states": [[0, "IDLE"], [330, "SENSOR_FAULT"], [630, "IDLE"], [730, "SENSOR_FAULT"], [800, "IDLE"]],
        "actions": [
            {"t": 330, "type": "notify_fault", "urgent": False},
            {"t": 730, "type": "notify_fault", "urgent": False},
        ],
        "events": [
            {"t": 330, "type": "sensor_fault"},
            {"t": 630, "type": "sensor_recovered"},
            {"t": 730, "type": "sensor_fault"},
            {"t": 800, "type": "sensor_recovered"},
        ],
    },
)

# S11 -------------------------------------------------------------------
# As S01 heat-up (HEATING@110, attended@140). Last presence 390 →
# UNATTENDED_HOT@480, LOCAL_ALERT@690. Link down 750..1090 → family steps at
# 870 / 990 are queued; link_lost@810 (60 s) but the alert state is kept.
# Link back at 1100 → deliver 2 queued. Person back 1200, confirmed 1210.
# Off at 1250 → COOLING@1270. Link down 1400..1590 while cooling (calm) →
# OFFLINE@1460, back at 1600 → COOLING. Not hot at 1760.
scenario(
    id="11-wifi-loss-during-alert",
    title="Wi-Fi loss during an alert",
    stove="glass",
    summary="The router drops out in the middle of an alert. The chime keeps going; messages are held and sent when Wi-Fi returns.",
    config={},
    samples=build_samples(
        1800,
        [(0, const(22.0)), (60, ramp(22, 120, 60, 240)), (1250, decay(120, 22, 300, 1250))],
        AMB,
        busy(0, 400) | busy(1200, 1300),
        extra=dict(
            [(t, {"link_up": False}) for t in range(750, 1100, 10)]
            + [(t, {"link_up": False}) for t in range(1400, 1600, 10)]
        ),
    ),
    world=[
        {"t": 0, "person": "in", "burners": [0, 0, 0, 0], "pots": [False, True, False, False], "wifi": True},
        {"t": 60, "burners": [0, 6, 0, 0]},
        {"t": 400, "person": "out"},
        {"t": 750, "wifi": False},
        {"t": 1100, "wifi": True},
        {"t": 1200, "person": "in"},
        {"t": 1250, "burners": [0, 0, 0, 0]},
        {"t": 1300, "person": "out"},
        {"t": 1400, "wifi": False},
        {"t": 1600, "wifi": True},
    ],
    story=[
        {"t": 400, "text": "Yusuf leaves with a pan still on."},
        {"t": 690, "text": "Local chime starts."},
        {"t": 750, "text": "The home router drops out."},
        {"t": 870, "text": "Time to tell Amina, but there's no internet. The message is held on the device. The chime keeps going."},
        {"t": 1100, "text": "Wi-Fi is back: both held messages go out immediately, marked as delayed."},
        {"t": 1210, "text": "Yusuf is back. Resolved, and everyone is told."},
        {"t": 1460, "text": "Wi-Fi drops again while the stove cools. Nothing urgent, so the device just shows offline."},
        {"t": 1600, "text": "Back online."},
    ],
    expect={
        "states": [
            [0, "IDLE"], [110, "HEATING"], [140, "COOKING_ATTENDED"], [480, "UNATTENDED_HOT"],
            [690, "LOCAL_ALERT"], [870, "FAMILY_ALERT"], [1210, "COOKING_ATTENDED"], [1270, "COOLING"],
            [1460, "OFFLINE"], [1600, "COOLING"], [1760, "IDLE"],
        ],
        "actions": [
            {"t": 690, "type": "local_alert_start"},
            {"t": 870, "type": "notify_primary", "queued": True},
            {"t": 990, "type": "notify_all", "queued": True},
            {"t": 1100, "type": "deliver_queued", "count": 2},
            {"t": 1210, "type": "local_alert_stop"},
            {"t": 1210, "type": "notify_resolved", "by": "presence"},
        ],
        "events": [
            {"t": 810, "type": "link_lost"},
            {"t": 1100, "type": "link_restored"},
            {"t": 1210, "type": "alert_resolved", "by": "presence"},
            {"t": 1460, "type": "link_lost"},
            {"t": 1600, "type": "link_restored"},
        ],
    },
)

# S12 -------------------------------------------------------------------
# Ramp 22→100 over 60..300 (0.325 °C/s): t=140 first ≥ 47 (48.0).
# Turned DOWN (not off) at 600: approaches 62 °C (τ=155). Slope at 620 is
# -1.31 with a 4.6 °C drop → COOLING@620. The regression slope of the
# approach first rises above -0.3 °C/min at t=1270 (-0.293; 1260 is -0.320),
# found with the independent check in shared/vectors/README.md. Still hot
# (delta 40) and absent 660 s ≥ 300 → LOCAL_ALERT@1270 straight from COOLING.
# Primary@1450, all@1570. "I'm calling" @1640. Yusuf walks in at 1840
# (confirmed 1850). Off at 1900 (62 °C, τ=300): 1910 drop 1.3, 1920 drop 2.6
# (< 3 °C), 1930 drop 3.8 and slope -1.35 → COOLING@1930. 2140 rounds to
# 40.0 °C (delta exactly 18, still hot), 2150 reads 39.4 → IDLE@2150.
scenario(
    id="12-overnight-warmer",
    title="Overnight low-heat warmer",
    stove="coil",
    summary="Yusuf turns the soup down to “warm” and goes to bed. It's not cooling any more, so StillHot alerts.",
    config={},
    samples=build_samples(
        2200,
        [(0, const(22.0)), (60, ramp(22, 100, 60, 300)), (600, decay(100, 62, 155, 600)), (1900, decay(62, 22, 300, 1900))],
        AMB,
        busy(0, 620) | busy(1840, 1910),
        extra={1640: {"command": "calling"}},
    ),
    world=[
        {"t": 0, "person": "in", "burners": [0, 0, 0, 0], "pots": [False, False, True, False]},
        {"t": 60, "burners": [0, 0, 5, 0]},
        {"t": 600, "burners": [0, 0, 2, 0]},
        {"t": 620, "person": "out"},
        {"t": 1840, "person": "in"},
        {"t": 1900, "burners": [0, 0, 0, 0]},
        {"t": 1910, "person": "out"},
    ],
    story=[
        {"t": 0, "text": "9:30 pm. Soup for a late snack."},
        {"t": 600, "text": "Yusuf turns the burner down to “warm”, not off, and goes to bed."},
        {"t": 620, "text": "At first it looks like cooling, so StillHot holds off."},
        {"t": 1270, "text": "But the temperature has levelled off at about 62 °C. Not cooling. Still hot. No one around. Chime."},
        {"t": 1450, "text": "Amina gets the message."},
        {"t": 1640, "text": "She taps “I'm calling” and phones her dad."},
        {"t": 1850, "text": "The phone wakes him; he walks into the kitchen. Resolved."},
        {"t": 1900, "text": "He turns it off properly."},
    ],
    expect={
        "states": [
            [0, "IDLE"], [140, "HEATING"], [170, "COOKING_ATTENDED"], [620, "COOLING"], [1270, "LOCAL_ALERT"],
            [1450, "FAMILY_ALERT"], [1640, "ACKNOWLEDGED"], [1850, "COOKING_ATTENDED"], [1930, "COOLING"],
            [2150, "IDLE"],
        ],
        "actions": [
            {"t": 1270, "type": "local_alert_start"},
            {"t": 1450, "type": "notify_primary"},
            {"t": 1570, "type": "notify_all"},
            {"t": 1850, "type": "local_alert_stop"},
            {"t": 1850, "type": "notify_resolved", "by": "presence"},
        ],
        "events": [
            {"t": 1640, "type": "acknowledged", "kind": "calling"},
            {"t": 1850, "type": "alert_resolved", "by": "presence"},
        ],
    },
)

# S13 -------------------------------------------------------------------
# As S04 heat-up (HEATING@130, attended@160). Last presence 410 →
# UNATTENDED_HOT@500. Cat blips at 560, 650, 760 are single hits: each is
# logged as ignored at blip+40 (first sample > 30 s later) and does not reset
# the absence clock → LOCAL_ALERT@710, primary@890. Yusuf back at 950,
# confirmed 960 → resolved.
scenario(
    id="13-pet-passing",
    title="Pet passing",
    stove="gas",
    summary="The cat wanders through while the stove is unattended. A single blip of motion doesn't cancel the alert.",
    config={},
    samples=build_samples(
        1100,
        [(0, const(22.0)), (60, ramp(22, 110, 60, 300))],
        AMB,
        busy(0, 420) | {560, 650, 760} | busy(950, 1100),
    ),
    world=[
        {"t": 0, "person": "in", "burners": [0, 0, 0, 0], "pots": [True, False, False, False]},
        {"t": 60, "burners": [5, 0, 0, 0]},
        {"t": 420, "person": "out"},
        {"t": 560, "pet": True}, {"t": 570, "pet": False},
        {"t": 650, "pet": True}, {"t": 660, "pet": False},
        {"t": 760, "pet": True}, {"t": 770, "pet": False},
        {"t": 950, "person": "in"},
    ],
    story=[
        {"t": 420, "text": "Yusuf goes out to the garden. The pan is still on."},
        {"t": 560, "text": "The cat strolls past. One blip of motion."},
        {"t": 600, "text": "One blip isn't enough to count as a person, so it's ignored."},
        {"t": 710, "text": "Chime. The cat didn't fool it."},
        {"t": 890, "text": "Amina is told."},
        {"t": 960, "text": "Yusuf is back. Resolved. (Limitation: a pet that lingers could be mistaken for a person.)"},
    ],
    expect={
        "states": [
            [0, "IDLE"], [130, "HEATING"], [160, "COOKING_ATTENDED"], [500, "UNATTENDED_HOT"],
            [710, "LOCAL_ALERT"], [890, "FAMILY_ALERT"], [960, "COOKING_ATTENDED"],
        ],
        "actions": [
            {"t": 710, "type": "local_alert_start"},
            {"t": 890, "type": "notify_primary"},
            {"t": 960, "type": "local_alert_stop"},
            {"t": 960, "type": "notify_resolved", "by": "presence"},
        ],
        "events": [
            {"t": 600, "type": "presence_ignored", "blip_t": 560},
            {"t": 690, "type": "presence_ignored", "blip_t": 650},
            {"t": 800, "type": "presence_ignored", "blip_t": 760},
            {"t": 960, "type": "alert_resolved", "by": "presence"},
        ],
    },
)

# S14 -------------------------------------------------------------------
# Two burners: ramp 22→130 over 60..300 (0.45 °C/s): t=120 first ≥ 47
# (49.0). At 900 the big pot is taken off; the reading falls toward 80 °C
# (τ=60) because burner B is still on. 910: slope -1.05, drop 5.3 →
# COOLING@910. Regression slope first rises above -0.3 at t=1280 (-0.293;
# 1270 is -0.349), independent check in README. Absent since 900 → 380 s ≥
# 300 → LOCAL_ALERT@1280. Primary@1460. Back at 1480, confirmed 1490.
scenario(
    id="14-two-burners",
    title="Two burners",
    stove="gas",
    summary="One burner goes off, the other stays on. The partial drop looks like cooling at first, then levels off and StillHot alerts.",
    config={},
    samples=build_samples(
        1600,
        [(0, const(22.0)), (60, ramp(22, 130, 60, 300)), (900, decay(130, 80, 60, 900))],
        AMB,
        busy(0, 910) | busy(1480, 1600),
    ),
    world=[
        {"t": 0, "person": "in", "burners": [0, 0, 0, 0], "pots": [True, True, False, False]},
        {"t": 60, "burners": [7, 4, 0, 0]},
        {"t": 900, "burners": [0, 4, 0, 0], "pots": [False, True, False, False]},
        {"t": 910, "person": "out"},
        {"t": 1480, "person": "in"},
    ],
    story=[
        {"t": 60, "text": "Two burners on: potatoes and gravy."},
        {"t": 900, "text": "Potatoes done: that burner goes off. The gravy burner stays on low."},
        {"t": 910, "text": "The single sensor sees the average heat drop, which looks like cooling for a while."},
        {"t": 1280, "text": "The temperature levels off. Something is still on, and no one's been here for over 5 minutes. Chime."},
        {"t": 1460, "text": "Amina is told."},
        {"t": 1490, "text": "Yusuf comes back for the gravy. Resolved."},
    ],
    expect={
        "states": [
            [0, "IDLE"], [120, "HEATING"], [150, "COOKING_ATTENDED"], [910, "COOLING"], [1280, "LOCAL_ALERT"],
            [1460, "FAMILY_ALERT"], [1490, "COOKING_ATTENDED"],
        ],
        "actions": [
            {"t": 1280, "type": "local_alert_start"},
            {"t": 1460, "type": "notify_primary"},
            {"t": 1490, "type": "local_alert_stop"},
            {"t": 1490, "type": "notify_resolved", "by": "presence"},
        ],
        "events": [{"t": 1490, "type": "alert_resolved", "by": "presence"}],
    },
)

# S15 -------------------------------------------------------------------
# Oil on high: ramp 22→260 over 60..300 (0.99167 °C/s): t=90 first ≥ 47
# (51.8). Last presence 140 → UNATTENDED_HOT@230. At 270 the reading is
# 230.3 ≥ 230 (high heat) so the absence limit drops to 120 s; absent 130 →
# LOCAL_ALERT@270. Primary@450, all@570. Back 600, confirmed 610.
# Off at 650 (τ=300): 660 reads 252.2, slope -1.54, drop 7.8 → COOLING@660.
# Not hot (<40) at 1430.
scenario(
    id="15-fast-heating-oil",
    title="Fast-heating oil",
    stove="gas",
    summary="A pan of oil on high heats past 230 °C with no one around. StillHot shortens the wait to 2 minutes.",
    config={},
    samples=build_samples(
        1500,
        [(0, const(22.0)), (60, ramp(22, 260, 60, 300)), (650, decay(260, 22, 300, 650))],
        AMB,
        busy(0, 150) | busy(600, 700),
    ),
    world=[
        {"t": 0, "person": "in", "burners": [0, 0, 0, 0], "pots": [False, False, False, True]},
        {"t": 60, "burners": [0, 0, 0, 10]},
        {"t": 150, "person": "out"},
        {"t": 600, "person": "in"},
        {"t": 650, "burners": [0, 0, 0, 0]},
        {"t": 700, "person": "out"},
    ],
    story=[
        {"t": 60, "text": "Oil on high for frying."},
        {"t": 150, "text": "The doorbell. Yusuf goes to answer it."},
        {"t": 270, "text": "Very high heat (over 230 °C) and no one around. StillHot doesn't wait the usual 5 minutes."},
        {"t": 450, "text": "Amina is told."},
        {"t": 610, "text": "Yusuf is back. Resolved."},
        {"t": 650, "text": "Burner off. Cooling."},
    ],
    expect={
        "states": [
            [0, "IDLE"], [90, "HEATING"], [120, "COOKING_ATTENDED"], [230, "UNATTENDED_HOT"],
            [270, "LOCAL_ALERT"], [450, "FAMILY_ALERT"], [610, "COOKING_ATTENDED"], [660, "COOLING"],
            [1430, "IDLE"],
        ],
        "actions": [
            {"t": 270, "type": "local_alert_start"},
            {"t": 450, "type": "notify_primary"},
            {"t": 570, "type": "notify_all"},
            {"t": 610, "type": "local_alert_stop"},
            {"t": 610, "type": "notify_resolved", "by": "presence"},
        ],
        "events": [
            {"t": 270, "type": "high_heat"},
            {"t": 610, "type": "alert_resolved", "by": "presence"},
        ],
    },
)

# S16 -------------------------------------------------------------------
# As S06 heat-up (HEATING@170, attended@200). Last presence 390 →
# UNATTENDED_HOT@480, LOCAL_ALERT@690, primary@870. "False alarm" @930 stops
# the chime. Still hot & nobody seen → re-arms at 930+1800 = 2730 (chime
# restarts), primary@2910. Yusuf back 3000, confirmed 3010.
scenario(
    id="16-false-alarm-feedback",
    title="False alarm feedback",
    stove="gas",
    summary="Amina knows her dad is slow-cooking on purpose and taps “False alarm”. StillHot still checks again later.",
    config={},
    samples=build_samples(
        3100,
        [(0, const(22.0)), (60, ramp(22, 95, 60, 360))],
        AMB,
        busy(0, 400) | busy(3000, 3100),
        extra={930: {"command": "false_alarm"}},
    ),
    world=[
        {"t": 0, "person": "in", "burners": [0, 0, 0, 0], "pots": [False, True, False, False]},
        {"t": 60, "burners": [0, 3, 0, 0]},
        {"t": 400, "person": "out"},
        {"t": 3000, "person": "in"},
    ],
    story=[
        {"t": 400, "text": "Yusuf leaves beans slow-cooking and goes to the garden. He told Amina earlier."},
        {"t": 870, "text": "Amina gets the message."},
        {"t": 930, "text": "She taps “False alarm”. The chime stops, and her feedback is saved to help tune StillHot."},
        {"t": 2730, "text": "30 minutes later it's still hot and still no one around. StillHot checks again. Safety first."},
        {"t": 3010, "text": "Yusuf comes in. Resolved."},
    ],
    expect={
        "states": [
            [0, "IDLE"], [170, "HEATING"], [200, "COOKING_ATTENDED"], [480, "UNATTENDED_HOT"],
            [690, "LOCAL_ALERT"], [870, "FAMILY_ALERT"], [930, "ACKNOWLEDGED"], [2730, "LOCAL_ALERT"],
            [2910, "FAMILY_ALERT"], [3010, "COOKING_ATTENDED"],
        ],
        "actions": [
            {"t": 690, "type": "local_alert_start"},
            {"t": 870, "type": "notify_primary"},
            {"t": 930, "type": "local_alert_stop"},
            {"t": 2730, "type": "local_alert_start"},
            {"t": 2910, "type": "notify_primary"},
            {"t": 3010, "type": "local_alert_stop"},
            {"t": 3010, "type": "notify_resolved", "by": "presence"},
        ],
        "events": [
            {"t": 930, "type": "acknowledged", "kind": "false_alarm"},
            {"t": 2730, "type": "rearmed"},
            {"t": 3010, "type": "alert_resolved", "by": "presence"},
        ],
    },
)

# S17 -------------------------------------------------------------------
# As S04 heat-up (HEATING@130, attended@160). Last presence 410 →
# UNATTENDED_HOT@500, LOCAL_ALERT@710, primary@890, all@1010.
# "Acknowledge" @1100 keeps the chime. Nobody arrives → re-arm at
# 1100+900 = 2000 (chime already on, so no new start action).
# The range's own auto shut-off kicks in at 2100 (τ=300): 2110 drop 2.9 → no;
# 2120 slope -1.60, drop 5.7 → COOLING@2120, resolved by cooling.
# Not hot (<40) at 2580 (x > 300·ln(88/18) = 476 → 2100+480).
scenario(
    id="17-acknowledged-then-cooled",
    title="Acknowledged, then cooled",
    stove="glass",
    summary="Amina acknowledges, but nobody can get there. StillHot re-alerts after 15 minutes, then sees the stove cool.",
    config={},
    samples=build_samples(
        2700,
        [(0, const(22.0)), (60, ramp(22, 110, 60, 300)), (2100, decay(110, 22, 300, 2100))],
        AMB,
        busy(0, 420),
        extra={1100: {"command": "acknowledge"}},
    ),
    world=[
        {"t": 0, "person": "in", "burners": [0, 0, 0, 0], "pots": [True, False, False, False]},
        {"t": 60, "burners": [5, 0, 0, 0]},
        {"t": 420, "person": "out"},
        {"t": 2100, "burners": [0, 0, 0, 0]},
    ],
    story=[
        {"t": 420, "text": "Yusuf heads out; the stove is on."},
        {"t": 890, "text": "Amina is told."},
        {"t": 1100, "text": "She taps Acknowledge, but she's 40 minutes away and the neighbour isn't home."},
        {"t": 2000, "text": "15 minutes later, still hot, still no one: StillHot alerts everyone again."},
        {"t": 2100, "text": "The range's own auto shut-off turns the burner off."},
        {"t": 2120, "text": "StillHot sees it cooling and tells everyone it's resolved."},
    ],
    expect={
        "states": [
            [0, "IDLE"], [130, "HEATING"], [160, "COOKING_ATTENDED"], [500, "UNATTENDED_HOT"],
            [710, "LOCAL_ALERT"], [890, "FAMILY_ALERT"], [1100, "ACKNOWLEDGED"], [2000, "LOCAL_ALERT"],
            [2120, "COOLING"], [2580, "IDLE"],
        ],
        "actions": [
            {"t": 710, "type": "local_alert_start"},
            {"t": 890, "type": "notify_primary"},
            {"t": 1010, "type": "notify_all"},
            {"t": 2120, "type": "local_alert_stop"},
            {"t": 2120, "type": "notify_resolved", "by": "cooling"},
        ],
        "events": [
            {"t": 1100, "type": "acknowledged", "kind": "acknowledge"},
            {"t": 2000, "type": "rearmed"},
            {"t": 2120, "type": "alert_resolved", "by": "cooling"},
        ],
    },
)

# S18 -------------------------------------------------------------------
# As S04 heat-up. LOCAL_ALERT@710. IR reads fail from 800 → fault at 830
# while an alert is open: the chime stops and the family is told urgently
# (we can't see the stove any more). Valid again from 1000 (still 110 °C) →
# recovered at 1030, re-evaluated from scratch: HEATING@1030, confirmed at
# 1060 with absence 650 s → LOCAL_ALERT@1060, primary@1240. Back 1300,
# confirmed 1310.
scenario(
    id="18-sensor-fault-during-alert",
    title="Sensor fault during an alert",
    stove="glass",
    summary="The sensor fails mid-alert. StillHot doesn't go silent; it tells the family straight away that it lost sight of the stove.",
    config={},
    samples=build_samples(
        1400,
        [(0, const(22.0)), (60, ramp(22, 110, 60, 300)), (800, null()), (1000, const(110.0))],
        AMB,
        busy(0, 420) | busy(1300, 1400),
    ),
    world=[
        {"t": 0, "person": "in", "burners": [0, 0, 0, 0], "pots": [True, False, False, False]},
        {"t": 60, "burners": [5, 0, 0, 0]},
        {"t": 420, "person": "out"},
        {"t": 1300, "person": "in"},
    ],
    story=[
        {"t": 710, "text": "Chime: hot and no one around."},
        {"t": 800, "text": "The sensor stops answering mid-alert (simulated fault)."},
        {"t": 830, "text": "StillHot can't see the stove, so it tells the family right away instead of going quiet."},
        {"t": 1030, "text": "Readings return. Still hot."},
        {"t": 1060, "text": "Still no one, so the alert restarts."},
        {"t": 1310, "text": "Yusuf is back. Resolved."},
    ],
    expect={
        "states": [
            [0, "IDLE"], [130, "HEATING"], [160, "COOKING_ATTENDED"], [500, "UNATTENDED_HOT"],
            [710, "LOCAL_ALERT"], [830, "SENSOR_FAULT"], [1030, "HEATING"], [1060, "LOCAL_ALERT"],
            [1240, "FAMILY_ALERT"], [1310, "COOKING_ATTENDED"],
        ],
        "actions": [
            {"t": 710, "type": "local_alert_start"},
            {"t": 830, "type": "local_alert_stop"},
            {"t": 830, "type": "notify_fault", "urgent": True},
            {"t": 1060, "type": "local_alert_start"},
            {"t": 1240, "type": "notify_primary"},
            {"t": 1310, "type": "local_alert_stop"},
            {"t": 1310, "type": "notify_resolved", "by": "presence"},
        ],
        "events": [
            {"t": 830, "type": "sensor_fault"},
            {"t": 1030, "type": "sensor_recovered"},
            {"t": 1310, "type": "alert_resolved", "by": "presence"},
        ],
    },
)


def main():
    index = []
    for sc in SCENARIOS:
        doc = {
            "schema": "stillhot.vector/1",
            "id": sc["id"],
            "title": sc["title"],
            "summary": sc["summary"],
            "stove": sc["stove"],
            "sample_period_s": PERIOD,
            "config": sc["config"],
            "world": sc["world"],
            "story": sc["story"],
            "samples": sc["samples"],
            "expect": sc["expect"],
            "disclaimer": "Illustrative, fictional sensor trace for testing. Not field data.",
        }
        path = os.path.join(HERE, sc["id"] + ".json")
        with open(path, "w") as f:
            json.dump(doc, f, indent=1)
            f.write("\n")
        index.append({"id": sc["id"], "title": sc["title"], "summary": sc["summary"], "stove": sc["stove"]})
    with open(os.path.join(HERE, "index.json"), "w") as f:
        json.dump(index, f, indent=1)
        f.write("\n")
    print("wrote", len(SCENARIOS), "vectors")


if __name__ == "__main__":
    main()
