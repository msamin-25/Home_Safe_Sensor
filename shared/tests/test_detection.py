"""Reference detector: golden vectors + targeted unit tests."""

import math
import os
import sys

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "detection"))
sys.path.insert(0, HERE)

import stillhot_detect as sd  # noqa: E402
from vector_harness import check_vector, load_vectors  # noqa: E402

VECTORS = load_vectors()


def test_at_least_fifteen_vectors():
    assert len(VECTORS) >= 15


@pytest.mark.parametrize("vector", VECTORS, ids=[v["id"] for v in VECTORS])
def test_golden_vector(vector):
    diffs = check_vector(sd, vector)
    assert diffs == [], diffs


def _sample(t, surface=22.0, ambient=22.0, presence=False, **kw):
    s = {"t": t, "surface_c": surface, "ambient_c": ambient, "presence": presence}
    s.update(kw)
    return s


def _hot_unattended_detector(**cfg):
    """Detector that is in LOCAL_ALERT at t=400 (hot from 0, never anyone)."""
    det = sd.Detector(sd.make_config(cfg))
    out = None
    for t in range(0, 410, 10):
        out = det.step(_sample(t, surface=120.0))
    return det, out


def test_unknown_config_key_rejected():
    with pytest.raises(KeyError):
        sd.make_config({"NOPE": 1})


def test_partial_config_dict_is_completed():
    det = sd.Detector({"T_ABSENT_S": 120})
    assert det.cfg["HOT_DELTA_C"] == 25.0
    assert det.cfg["T_ABSENT_S"] == 120


def test_never_seen_presence_counts_absence_from_first_sample():
    det, out = _hot_unattended_detector()
    # Heat confirmed at 30, absent ≥ 300 at t=300 → LOCAL_ALERT.
    assert out["state"] == sd.FAMILY_ALERT or out["state"] == sd.LOCAL_ALERT
    assert out["absent_s"] == 400


def test_next_step_countdowns():
    det = sd.Detector()
    for t in range(0, 200, 10):
        out = det.step(_sample(t, surface=120.0))
    assert out["state"] == sd.UNATTENDED_HOT
    assert out["next_step"] == {"type": "local_alert_start", "in_s": 110}
    for t in range(200, 310, 10):
        out = det.step(_sample(t, surface=120.0))
    assert out["state"] == sd.LOCAL_ALERT
    assert out["next_step"] == {"type": "notify_primary", "in_s": 180}


def test_next_step_after_all_steps_and_ack():
    det = sd.Detector()
    for t in range(0, 900, 10):
        out = det.step(_sample(t, surface=120.0))
    assert out["next_step"] is None  # SMS disabled, everyone notified
    out = det.step(_sample(900, surface=120.0, command="calling"))
    assert out["state"] == sd.ACKNOWLEDGED
    assert out["next_step"] == {"type": "rearm", "in_s": 900}


def test_next_step_sms_when_enabled():
    det = sd.Detector(sd.make_config({"SMS_FALLBACK_ENABLED": True}))
    for t in range(0, 610, 10):
        out = det.step(_sample(t, surface=120.0))
    assert out["next_step"]["type"] == "notify_sms"


def test_high_heat_shortens_countdown():
    det = sd.Detector()
    for t in range(0, 100, 10):
        out = det.step(_sample(t, surface=240.0))
    assert out["state"] == sd.UNATTENDED_HOT
    assert out["next_step"] == {"type": "local_alert_start", "in_s": 30}


def test_commands_outside_alert_are_ignored():
    det = sd.Detector()
    out = det.step(_sample(0, command="acknowledge"))
    assert {"t": 0, "type": "command_ignored", "kind": "acknowledge"} in out["events"]
    out = det.step(_sample(10, command="bogus"))
    assert {"t": 10, "type": "command_rejected", "kind": "bogus"} in out["events"]


def test_nan_and_bool_readings_are_invalid():
    det = sd.Detector()
    det.step(_sample(0))
    for i, bad in enumerate([math.nan, True, "hot", float("inf")]):
        out = det.step(_sample(10 + i * 10, surface=bad))
    assert out["state"] == sd.SENSOR_FAULT


def test_ambient_fault_also_counts():
    det = sd.Detector()
    for t in range(0, 40, 10):
        out = det.step(_sample(t, ambient=None))
    assert out["state"] == sd.SENSOR_FAULT
    assert out["next_step"] is None


def test_offline_shown_only_when_calm():
    det = sd.Detector()
    for t in range(0, 70, 10):
        out = det.step(_sample(t, link_up=False))
    assert out["state"] == sd.OFFLINE
    out = det.step(_sample(70, link_up=None))  # None treated as up
    assert out["state"] == sd.IDLE


def test_snapshot_round_trip_keys():
    det, _ = _hot_unattended_detector()
    snap = det.snapshot()
    assert snap["inner"] in sd.ALL_STATES
    assert snap["hot"] is True


def test_regression_slope_degenerate():
    assert sd.regression_slope_per_min([]) is None
    assert sd.regression_slope_per_min([(5, 1.0)]) is None
    assert sd.regression_slope_per_min([(5, 1.0), (5, 2.0)]) is None
    assert sd.regression_slope_per_min([(0, 0.0), (60, -1.0)]) == -1.0


def test_heating_transient_returns_to_idle():
    det = sd.Detector()
    det.step(_sample(0))
    out = det.step(_sample(10, surface=80.0))
    assert out["state"] == sd.HEATING
    out = det.step(_sample(20, surface=22.0))
    assert out["state"] == sd.IDLE


def test_cooling_during_heat_confirmation_goes_to_cooling():
    # Device boots above a stove that is already cooling. With a confirmation
    # window longer than the minimum slope span, cooling is known by the time
    # heat is confirmed, so HEATING goes straight to COOLING.
    det = sd.Detector(sd.make_config({"HEAT_CONFIRM_S": 90}))
    states = []
    for i, t in enumerate(range(0, 100, 10)):
        states.append(det.step(_sample(t, surface=200.0 - 4.0 * i))["state"])
    assert states[0] == sd.HEATING
    assert states[-1] == sd.COOLING


def test_fault_while_link_down_queues_fault_notice():
    det = sd.Detector()
    out = None
    for t in range(0, 40, 10):
        out = det.step(_sample(t, surface=None, link_up=False))
    assert out["actions"] == [{"t": 30, "type": "notify_fault", "urgent": False, "queued": True}]


def test_rearm_preserves_family_notified_for_resolution_notice():
    det = sd.Detector()
    for t in range(0, 600, 10):
        det.step(_sample(t, surface=120.0))
    det.step(_sample(600, surface=120.0, command="acknowledge"))
    for t in range(610, 1510, 10):
        out = det.step(_sample(t, surface=120.0))
    assert out["state"] in (sd.LOCAL_ALERT, sd.FAMILY_ALERT)
    out = det.step(_sample(1510, surface=120.0, button=True))
    types = [a["type"] for a in out["actions"]]
    assert "notify_resolved" in types


def test_invalid_sample_during_alert_does_not_delay_ladder():
    det = sd.Detector()
    for t in range(0, 300, 10):
        det.step(_sample(t, surface=120.0))
    # Local alert started at 300 (absence ≥ 300). Primary due at 480.
    for t in range(300, 480, 10):
        det.step(_sample(t, surface=120.0))
    out = det.step(_sample(480, surface=None))
    assert {"t": 480, "type": "notify_primary"} in out["actions"]


def test_alert_resolved_when_reading_drops_straight_to_cold():
    # Induction pan lifted mid-alert: the reading falls below the hot exit
    # thresholds in one sample, before the COOLING state is ever shown.
    det, out = _hot_unattended_detector()
    assert out["state"] in (sd.LOCAL_ALERT, sd.FAMILY_ALERT)
    out = det.step(_sample(410, surface=30.0))
    assert out["state"] == sd.IDLE
    assert {"t": 410, "type": "alert_resolved", "by": "cooling"} in out["events"]
    assert {"t": 410, "type": "local_alert_stop"} in out["actions"]
