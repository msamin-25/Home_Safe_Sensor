"""StillHot detection state machine — the single source of truth.

Pure, deterministic and dependency-free. Written in the subset of Python that
MicroPython supports (no dataclasses, typing, enum or compensated ``sum()``),
so the exact same file runs on the ESP32-C3, in the backend and in tests.

The TypeScript port in ``frontend/src/detection/detector.ts`` mirrors this file
formula-for-formula. Both must pass every golden vector in ``shared/vectors``.

All thresholds are *starting estimates* chosen from first principles and must be
tuned with labelled field data. See ``shared/detection/README.md`` for the
rationale behind every value.

StillHot is a reminder, not a certified safety device.
"""

VERSION = "1.0.0"

# --- States -----------------------------------------------------------------
IDLE = "IDLE"
HEATING = "HEATING"
COOKING_ATTENDED = "COOKING_ATTENDED"
UNATTENDED_HOT = "UNATTENDED_HOT"
LOCAL_ALERT = "LOCAL_ALERT"
FAMILY_ALERT = "FAMILY_ALERT"
ACKNOWLEDGED = "ACKNOWLEDGED"
COOLING = "COOLING"
SENSOR_FAULT = "SENSOR_FAULT"
OFFLINE = "OFFLINE"

ALL_STATES = (
    IDLE,
    HEATING,
    COOKING_ATTENDED,
    UNATTENDED_HOT,
    LOCAL_ALERT,
    FAMILY_ALERT,
    ACKNOWLEDGED,
    COOLING,
    SENSOR_FAULT,
    OFFLINE,
)

# Inner states in which nothing urgent is happening; OFFLINE may be shown.
CALM_STATES = (IDLE, HEATING, COOKING_ATTENDED, COOLING)
# States in which the alert ladder is running.
ALERT_STATES = (LOCAL_ALERT, FAMILY_ALERT)
# States in which an alert episode is open (ladder running or paused by ack).
EPISODE_STATES = (LOCAL_ALERT, FAMILY_ALERT, ACKNOWLEDGED)
# States in which an unconfirmed motion blip is worth logging as ignored.
WATCH_STATES = (UNATTENDED_HOT, LOCAL_ALERT, FAMILY_ALERT, ACKNOWLEDGED)

# --- Commands from family members ---------------------------------------------
CMD_ACKNOWLEDGE = "acknowledge"
CMD_CALLING = "calling"
CMD_FALSE_ALARM = "false_alarm"
COMMANDS = (CMD_ACKNOWLEDGE, CMD_CALLING, CMD_FALSE_ALARM)

# --- Default configuration (all values are estimates, see README) ------------
DEFAULTS = {
    # Nominal sample period. The algorithm uses timestamps, not sample counts,
    # so jitter and dropped samples are tolerated.
    "SAMPLE_PERIOD_S": 10,
    # "Hot": surface above ambient by this much, or above the absolute floor.
    "HOT_DELTA_C": 25.0,
    "HOT_ABS_C": 55.0,
    # Hysteresis: once hot, stay hot until BOTH fall below these.
    "HOT_EXIT_DELTA_C": 18.0,
    "HOT_EXIT_ABS_C": 48.0,
    # Heat must persist this long before it counts (a hot kettle carried past).
    "HEAT_CONFIRM_S": 30,
    # Cooling = least-squares slope over this window.
    "COOLING_WINDOW_S": 120,
    "COOLING_MIN_SPAN_S": 60,
    "COOLING_ENTER_SLOPE_C_PER_MIN": -1.0,
    "COOLING_EXIT_SLOPE_C_PER_MIN": -0.3,
    "COOLING_MIN_DROP_C": 3.0,
    # PIR debounce: a hit only counts if another hit happened this recently.
    "PRESENCE_CONFIRM_WINDOW_S": 30,
    # A person standing still produces no PIR hits; hold presence this long.
    "PRESENCE_HOLD_S": 90,
    # Unattended threshold (T_absent) and the faster one for very high heat.
    "T_ABSENT_S": 300,
    "HIGH_HEAT_C": 230.0,
    "HIGH_HEAT_ABSENT_S": 120,
    # Escalation ladder, relative to T = local alert start.
    "LOCAL_GRACE_S": 180,
    "ALL_RECIPIENTS_S": 300,
    "SMS_FALLBACK_S": 480,
    "SMS_FALLBACK_ENABLED": False,
    # After an acknowledgement, re-alert if still hot and nobody came.
    "ACK_REARM_S": 900,
    "FALSE_ALARM_REARM_S": 1800,
    # Sensor validity.
    "FAULT_CONFIRM_S": 30,
    "FAULT_RECOVER_S": 30,
    "SURFACE_MIN_C": -40.0,
    "SURFACE_MAX_C": 380.0,
    "AMBIENT_MIN_C": -40.0,
    "AMBIENT_MAX_C": 125.0,
    # Link must be down this long before OFFLINE is reported.
    "OFFLINE_AFTER_S": 60,
}


def make_config(overrides=None):
    """Return a full config dict: DEFAULTS with ``overrides`` applied."""
    cfg = {}
    for key in DEFAULTS:
        cfg[key] = DEFAULTS[key]
    if overrides:
        for key in overrides:
            if key not in DEFAULTS:
                raise KeyError("unknown config key: " + str(key))
            cfg[key] = overrides[key]
    return cfg


def _valid_number(x, lo, hi):
    if x is None:
        return False
    if isinstance(x, bool):
        return False
    if not isinstance(x, (int, float)):
        return False
    if x != x:  # NaN
        return False
    return lo <= x <= hi


def regression_slope_per_min(history):
    """Least-squares slope of (t, value) pairs in °C per minute.

    Plain loops on purpose: identical floating-point order of operations in
    Python, MicroPython and JavaScript.
    """
    n = len(history)
    if n < 2:
        return None
    st = 0.0
    sv = 0.0
    for i in range(n):
        st += history[i][0]
        sv += history[i][1]
    mt = st / n
    mv = sv / n
    num = 0.0
    den = 0.0
    for i in range(n):
        dt = history[i][0] - mt
        num += dt * (history[i][1] - mv)
        den += dt * dt
    if den == 0.0:
        return None
    return num / den * 60.0


class Detector:
    """Deterministic StillHot detector.

    Feed one sample at a time with :meth:`step`. Each call returns a dict::

        {
          "t": int, "state": str, "inner": str,
          "hot": bool, "cooling": bool, "slope": float|None,
          "absent_s": int, "events": [...], "actions": [...],
          "next_step": {"type": str, "in_s": int} | None,
        }

    A sample is a dict with keys ``t`` (seconds), ``surface_c``, ``ambient_c``,
    ``presence`` (bool, PIR motion during the sample period) and optional
    ``button`` (bool, "I'm here" pressed), ``link_up`` (bool, default True) and
    ``command`` (one of COMMANDS, sent by a family member).
    """

    def __init__(self, config=None):
        if config is None:
            config = make_config()
        elif "HOT_DELTA_C" not in config or len(config) != len(DEFAULTS):
            config = make_config(config)
        self.cfg = config
        self.reset()

    # ------------------------------------------------------------------ state
    def reset(self):
        self.inner = IDLE
        self.reported = None
        self.first_t = None
        self.t = None
        # temperature
        self.history = []
        self.hot = False
        self.cooling = False
        self.slope = None
        self.heat_since = None
        self.high_heat_seen = False
        # presence
        self.last_presence = None
        self.last_raw_t = None
        self.pending_blip_t = None
        # alert episode
        self.alert_start = None
        self.notified_primary = False
        self.notified_all = False
        self.notified_sms = False
        self.family_notified = False
        self.beeping = False
        self.ack_t = None
        self.ack_kind = None
        # validity
        self.fault = False
        self.invalid_since = None
        self.valid_since = None
        # link
        self.link_down_since = None
        self.offline = False
        self.queue = []

    def snapshot(self):
        """Serializable internal state (used by firmware to survive reboots)."""
        return {
            "inner": self.inner,
            "hot": self.hot,
            "fault": self.fault,
            "offline": self.offline,
            "alert_start": self.alert_start,
            "last_presence": self.last_presence,
        }

    # --------------------------------------------------------------- helpers
    def _absent_s(self, t):
        ref = self.last_presence
        if ref is None:
            ref = self.first_t
        return t - ref

    def _reported_state(self):
        if self.fault:
            return SENSOR_FAULT
        if self.offline and self.inner in CALM_STATES:
            return OFFLINE
        return self.inner

    def _emit_family(self, actions, action, link_up):
        """Family-facing actions are queued while the link is down."""
        if not link_up:
            action["queued"] = True
            self.queue.append(action)
        actions.append(action)

    def _start_alert(self, t, actions):
        self.inner = LOCAL_ALERT
        self.alert_start = t
        self.notified_primary = False
        self.notified_all = False
        self.notified_sms = False
        self.ack_t = None
        self.ack_kind = None
        if not self.beeping:
            self.beeping = True
            actions.append({"t": t, "type": "local_alert_start"})

    def _end_episode(self, t, by, events, actions, link_up):
        """Close an alert episode (resolution by presence, button or cooling)."""
        events.append({"t": t, "type": "alert_resolved", "by": by})
        if self.beeping:
            self.beeping = False
            actions.append({"t": t, "type": "local_alert_stop"})
        if self.family_notified:
            self._emit_family(
                actions, {"t": t, "type": "notify_resolved", "by": by}, link_up
            )
        self._clear_episode()

    def _clear_episode(self):
        self.alert_start = None
        self.notified_primary = False
        self.notified_all = False
        self.notified_sms = False
        self.family_notified = False
        self.ack_t = None
        self.ack_kind = None

    def _escalate(self, t, actions, link_up):
        if self.inner not in ALERT_STATES or self.alert_start is None:
            return
        cfg = self.cfg
        elapsed = t - self.alert_start
        if elapsed >= cfg["LOCAL_GRACE_S"] and not self.notified_primary:
            self.notified_primary = True
            self.family_notified = True
            self.inner = FAMILY_ALERT
            self._emit_family(actions, {"t": t, "type": "notify_primary"}, link_up)
        if elapsed >= cfg["ALL_RECIPIENTS_S"] and not self.notified_all:
            self.notified_all = True
            self.family_notified = True
            self.inner = FAMILY_ALERT
            self._emit_family(actions, {"t": t, "type": "notify_all"}, link_up)
        if (
            cfg["SMS_FALLBACK_ENABLED"]
            and elapsed >= cfg["SMS_FALLBACK_S"]
            and not self.notified_sms
        ):
            self.notified_sms = True
            self.family_notified = True
            self.inner = FAMILY_ALERT
            self._emit_family(actions, {"t": t, "type": "notify_sms"}, link_up)

    def _next_step(self, t):
        """Countdown to the next escalation step, for UIs."""
        cfg = self.cfg
        if self.fault:
            return None
        if self.inner == UNATTENDED_HOT:
            limit = cfg["T_ABSENT_S"]
            if self.history and self.history[-1][1] >= cfg["HIGH_HEAT_C"]:
                limit = cfg["HIGH_HEAT_ABSENT_S"]
            return {"type": "local_alert_start", "in_s": max(0, limit - self._absent_s(t))}
        if self.inner in ALERT_STATES and self.alert_start is not None:
            elapsed = t - self.alert_start
            if not self.notified_primary:
                return {"type": "notify_primary", "in_s": cfg["LOCAL_GRACE_S"] - elapsed}
            if not self.notified_all:
                return {"type": "notify_all", "in_s": cfg["ALL_RECIPIENTS_S"] - elapsed}
            if cfg["SMS_FALLBACK_ENABLED"] and not self.notified_sms:
                return {"type": "notify_sms", "in_s": cfg["SMS_FALLBACK_S"] - elapsed}
            return None
        if self.inner == ACKNOWLEDGED and self.ack_t is not None:
            rearm = cfg["ACK_REARM_S"]
            if self.ack_kind == CMD_FALSE_ALARM:
                rearm = cfg["FALSE_ALARM_REARM_S"]
            return {"type": "rearm", "in_s": max(0, rearm - (t - self.ack_t))}
        return None

    # ------------------------------------------------------------- commands
    def _apply_command(self, t, kind, events, actions):
        if kind not in COMMANDS:
            events.append({"t": t, "type": "command_rejected", "kind": str(kind)})
            return
        if self.fault or self.inner not in ALERT_STATES:
            events.append({"t": t, "type": "command_ignored", "kind": kind})
            return
        self.inner = ACKNOWLEDGED
        self.ack_t = t
        self.ack_kind = kind
        events.append({"t": t, "type": "acknowledged", "kind": kind})
        # A false alarm stops the chime; a real acknowledgement keeps it going
        # so the parent still notices why the phone is ringing.
        if kind == CMD_FALSE_ALARM and self.beeping:
            self.beeping = False
            actions.append({"t": t, "type": "local_alert_stop"})

    # ------------------------------------------------------------- presence
    def _track_presence(self, t, presence, button, events):
        cfg = self.cfg
        window = cfg["PRESENCE_CONFIRM_WINDOW_S"]
        if self.pending_blip_t is not None and t - self.pending_blip_t > window:
            if self.inner in WATCH_STATES and not self.fault:
                events.append(
                    {"t": t, "type": "presence_ignored", "blip_t": self.pending_blip_t}
                )
            self.pending_blip_t = None
        confirmed = False
        via = None
        if presence:
            if self.last_raw_t is not None and t - self.last_raw_t <= window:
                confirmed = True
                via = "presence"
            self.last_raw_t = t
            if not confirmed and self.pending_blip_t is None:
                self.pending_blip_t = t
        if button:
            confirmed = True
            via = "button"
        if confirmed:
            self.last_presence = t
            self.pending_blip_t = None
        return via

    # ----------------------------------------------------------------- step
    def step(self, sample):
        cfg = self.cfg
        t = sample["t"]
        if self.first_t is None:
            self.first_t = t
        self.t = t
        events = []
        actions = []
        prev_reported = self.reported

        # 1. Commands from family members.
        command = sample.get("command")
        if command is not None:
            self._apply_command(t, command, events, actions)

        # 2. Network link.
        link_up = sample.get("link_up", True)
        if link_up is None:
            link_up = True
        if link_up:
            self.link_down_since = None
            if self.offline:
                self.offline = False
                events.append({"t": t, "type": "link_restored"})
            if self.queue:
                actions.append({"t": t, "type": "deliver_queued", "count": len(self.queue)})
                self.queue = []
        else:
            if self.link_down_since is None:
                self.link_down_since = t
            if not self.offline and t - self.link_down_since >= cfg["OFFLINE_AFTER_S"]:
                self.offline = True
                events.append({"t": t, "type": "link_lost"})

        # 3. Presence (tracked even while the IR sensor is faulty).
        via = self._track_presence(
            t, bool(sample.get("presence")), bool(sample.get("button")), events
        )

        # 4. Sensor validity.
        surface = sample.get("surface_c")
        ambient = sample.get("ambient_c")
        valid = _valid_number(
            surface, cfg["SURFACE_MIN_C"], cfg["SURFACE_MAX_C"]
        ) and _valid_number(ambient, cfg["AMBIENT_MIN_C"], cfg["AMBIENT_MAX_C"])

        evaluate = True
        if not valid:
            self.valid_since = None
            if self.invalid_since is None:
                self.invalid_since = t
            if not self.fault and t - self.invalid_since >= cfg["FAULT_CONFIRM_S"]:
                urgent = self.inner in EPISODE_STATES
                self.fault = True
                events.append({"t": t, "type": "sensor_fault"})
                if self.beeping:
                    self.beeping = False
                    actions.append({"t": t, "type": "local_alert_stop"})
                self._emit_family(
                    actions, {"t": t, "type": "notify_fault", "urgent": urgent}, link_up
                )
                self._clear_episode()
                self.inner = IDLE
                self.history = []
                self.hot = False
                self.cooling = False
                self.slope = None
                self.heat_since = None
                self.high_heat_seen = False
            evaluate = False
        else:
            self.invalid_since = None
            if self.fault:
                if self.valid_since is None:
                    self.valid_since = t
                if t - self.valid_since >= cfg["FAULT_RECOVER_S"]:
                    self.fault = False
                    self.valid_since = None
                    events.append({"t": t, "type": "sensor_recovered"})
                else:
                    evaluate = False

        if evaluate:
            self._evaluate(t, surface, ambient, via, events, actions, link_up)
        elif not self.fault:
            # A single bad reading must not delay the ladder.
            self._escalate(t, actions, link_up)

        reported = self._reported_state()
        if reported != prev_reported:
            self.reported = reported
            events.insert(
                0,
                {"t": t, "type": "state_changed", "from": prev_reported, "to": reported},
            )

        return {
            "t": t,
            "state": reported,
            "inner": self.inner,
            "hot": self.hot,
            "cooling": self.cooling,
            "slope": self.slope,
            "absent_s": self._absent_s(t),
            "events": events,
            "actions": actions,
            "next_step": self._next_step(t),
        }

    # ------------------------------------------------------------ evaluate
    def _evaluate(self, t, surface, ambient, via, events, actions, link_up):
        cfg = self.cfg

        # Temperature history for the cooling slope.
        self.history.append((t, surface))
        cutoff = t - cfg["COOLING_WINDOW_S"]
        while self.history and self.history[0][0] < cutoff:
            self.history.pop(0)

        delta = surface - ambient
        if self.hot:
            self.hot = not (
                delta < cfg["HOT_EXIT_DELTA_C"] and surface < cfg["HOT_EXIT_ABS_C"]
            )
        else:
            self.hot = delta >= cfg["HOT_DELTA_C"] or surface >= cfg["HOT_ABS_C"]

        slope = None
        if self.history[-1][0] - self.history[0][0] >= cfg["COOLING_MIN_SPAN_S"]:
            slope = regression_slope_per_min(self.history)
        self.slope = slope
        peak = self.history[0][1]
        for i in range(len(self.history)):
            if self.history[i][1] > peak:
                peak = self.history[i][1]
        drop = peak - surface
        if self.cooling:
            self.cooling = slope is not None and slope <= cfg["COOLING_EXIT_SLOPE_C_PER_MIN"]
        else:
            self.cooling = (
                slope is not None
                and slope <= cfg["COOLING_ENTER_SLOPE_C_PER_MIN"]
                and drop >= cfg["COOLING_MIN_DROP_C"]
            )

        # Not hot: everything winds down to IDLE.
        if not self.hot:
            if self.inner in EPISODE_STATES:
                self._end_episode(t, "cooling", events, actions, link_up)
            self.inner = IDLE
            self.heat_since = None
            self.high_heat_seen = False
            return

        if surface >= cfg["HIGH_HEAT_C"] and not self.high_heat_seen:
            self.high_heat_seen = True
            events.append({"t": t, "type": "high_heat"})

        if self.inner == IDLE:
            self.inner = HEATING
            self.heat_since = t

        if self.inner == HEATING:
            if t - self.heat_since < cfg["HEAT_CONFIRM_S"]:
                return
            if self.cooling:
                self.inner = COOLING
                return
            self._hot_eval(t, surface, via, events, actions, link_up)
            return

        if self.cooling:
            if self.inner in EPISODE_STATES:
                self._end_episode(t, "cooling", events, actions, link_up)
            self.inner = COOLING
            return

        if self.inner == ACKNOWLEDGED:
            if via is not None:
                self._end_episode(t, via, events, actions, link_up)
                self.inner = COOKING_ATTENDED
                return
            rearm = cfg["ACK_REARM_S"]
            if self.ack_kind == CMD_FALSE_ALARM:
                rearm = cfg["FALSE_ALARM_REARM_S"]
            if t - self.ack_t >= rearm:
                events.append({"t": t, "type": "rearmed"})
                family = self.family_notified
                self._start_alert(t, actions)
                self.family_notified = family
            return

        self._hot_eval(t, surface, via, events, actions, link_up)

    def _hot_eval(self, t, surface, via, events, actions, link_up):
        """Hot, heat confirmed and not cooling: attended, unattended or alert."""
        cfg = self.cfg
        absent = self._absent_s(t)
        limit = cfg["T_ABSENT_S"]
        if surface >= cfg["HIGH_HEAT_C"]:
            limit = cfg["HIGH_HEAT_ABSENT_S"]

        if self.inner in ALERT_STATES:
            if via is not None:
                self._end_episode(t, via, events, actions, link_up)
                self.inner = COOKING_ATTENDED
            else:
                self._escalate(t, actions, link_up)
            return

        if absent < cfg["PRESENCE_HOLD_S"]:
            self.inner = COOKING_ATTENDED
        elif absent < limit:
            self.inner = UNATTENDED_HOT
        else:
            self._start_alert(t, actions)
            self._escalate(t, actions, link_up)


def run_trace(samples, config=None):
    """Run a whole trace; return (outputs, states, actions, events).

    ``states`` is the list of reported-state changes as [t, state];
    ``events`` excludes ``state_changed`` (that is what ``states`` captures).
    """
    det = Detector(make_config(config))
    outputs = []
    states = []
    actions = []
    events = []
    for sample in samples:
        out = det.step(sample)
        outputs.append(out)
        for ev in out["events"]:
            if ev["type"] == "state_changed":
                states.append([ev["t"], ev["to"]])
            else:
                events.append(ev)
        for act in out["actions"]:
            actions.append(act)
    return outputs, states, actions, events
