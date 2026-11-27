"""Firmware tests on CPython with mocked hardware."""

import filecmp
import json
import os

import pytest
import stillhot_detect as fw_detect
from app import StillHotApp, new_boot_id
from comms import mqtt as mqtt_mod
from comms import provisioning
from fakes import FakeADC, FakeHW, FakeI2C, FakeMQTTClient, FakePin, FakePWM
from sensors.battery import Battery, volts_to_pct
from sensors.ir import MLX90614, raw_to_c
from sensors.pir import PIR
from ui.buzzer import Buzzer
from ui.led import StatusLED
from vector_harness import check_vector, load_vectors

from conftest import FW, ROOT

VECTORS = load_vectors()


# ------------------------------------------------------------- detector copy
def test_firmware_detector_is_an_exact_copy_of_shared():
    assert filecmp.cmp(os.path.join(ROOT, "shared", "detection", "stillhot_detect.py"),
                       os.path.join(FW, "lib", "stillhot_detect.py"), shallow=False)


@pytest.mark.parametrize("vector", VECTORS, ids=[v["id"] for v in VECTORS])
def test_firmware_copy_passes_golden_vectors(vector):
    assert fw_detect.__file__.startswith(os.path.join(FW, "lib"))
    assert check_vector(fw_detect, vector) == []


# ------------------------------------------------------------------ sensors
def test_mlx90614_conversion_and_errors():
    assert raw_to_c(0x3AF7) == pytest.approx(0x3AF7 * 0.02 - 273.15, abs=0.01)
    assert raw_to_c(0x8000) is None and raw_to_c(None) is None
    ok = MLX90614(FakeI2C({0x07: int((100 + 273.15) / 0.02), 0x06: int((22 + 273.15) / 0.02)}))
    s, a = ok.read()
    assert s == pytest.approx(100, abs=0.03) and a == pytest.approx(22, abs=0.03)
    broken = MLX90614(FakeI2C(fail=True))
    assert broken.read() == (None, None) and broken.errors == 2


def test_pir_latches_edges_between_samples():
    pin = FakePin(0)
    pir = PIR(pin)
    assert pir.motion_since_last() is False
    pin.handler(pin)  # motion happened and ended between samples
    assert pir.motion_since_last() is True
    assert pir.motion_since_last() is False
    pin.v = 1
    assert pir.motion_since_last() is True


def test_battery_percent_and_usb():
    assert volts_to_pct(3.2) == 100 and volts_to_pct(2.0) == 0 and volts_to_pct(2.6) == 50 and volts_to_pct(None) is None
    b = Battery(FakeADC(raw=int(65535 * 1.3 / 3.3)), FakePin(1))
    assert b.volts() == pytest.approx(2.6, abs=0.01) and b.percent() == 50 and b.on_usb() is True
    assert Battery(FakeADC(fail=True), FakePin(0)).percent() is None


def test_buzzer_chimes_gently_and_caps(monkeypatch):
    import ui.buzzer as bz

    now = [0]
    monkeypatch.setattr(bz, "ticks_ms", lambda: now[0])
    pwm = FakePWM()
    b = Buzzer(pwm)
    assert b.tick() is False
    b.start()
    assert b.tick() is True and b.played == 1
    now[0] = 10_000
    assert b.tick() is False  # every 30 s, not continuously
    now[0] = 31_000
    assert b.tick() is True
    now[0] = 601_000
    assert b.tick() is False  # capped after 10 minutes
    b.stop()
    assert ("duty", 0) in pwm.calls


def test_led_states():
    r, g = FakePin(), FakePin()
    led = StatusLED(r, g)
    led.show("COOKING_ATTENDED")
    assert (r.v, g.v) == (1, 1)
    led.show("FAMILY_ALERT")
    led.tick()
    led.tick()
    assert r.writes[-2:] == [1, 0] or r.writes[-2:] == [0, 1]


# --------------------------------------------------------------------- MQTT
def _link(**kw):
    client = FakeMQTTClient()
    link = mqtt_mod.Link("demo-0001", "broker", client_factory=lambda *a: client, **kw)
    return link, client


def test_mqtt_last_will_subscribe_and_publish():
    link, client = _link()
    assert link.connect()
    assert client.will == ("stillhot/demo-0001/status", json.dumps({"device_id": "demo-0001", "online": False}), True)
    assert client.subscribed == ["stillhot/demo-0001/command"]
    assert link.publish("event", {"x": 1})
    assert client.published[-1][0] == "stillhot/demo-0001/event"


def test_mqtt_outbox_while_offline_then_flush():
    link, client = _link()
    client.fail_connect = True
    assert link.connect() is False
    assert link.publish("telemetry", {"t": 1}) is False
    assert link.publish("event", {"seq": 1}) is False
    assert link.publish("status", {"online": True}) is False
    assert len(link.outbox) == 2  # telemetry is dropped, events/status kept
    client.fail_connect = False
    assert link.connect()
    assert [m[0] for m in client.published] == ["stillhot/demo-0001/event", "stillhot/demo-0001/status"]
    assert link.outbox == []


def test_mqtt_outbox_is_bounded_and_publish_failure_marks_offline(monkeypatch):
    monkeypatch.setattr(mqtt_mod, "OUTBOX_MAX", 3)
    link, client = _link()
    for i in range(5):
        link.publish("event", {"seq": i})
    assert len(link.outbox) == 3 and link.dropped == 2 and link.outbox[0][1]["seq"] == 2
    link.connect()
    client.fail_publish = True
    assert link.publish("event", {"seq": 9}) is False and link.connected is False


def test_mqtt_commands_reach_the_app_callback():
    link, client = _link()
    got = []
    link.on_command = got.append
    link.connect()
    client.inbox.append(("stillhot/demo-0001/command", b'{"command": "acknowledge"}'))
    client.inbox.append(("stillhot/demo-0001/command", b"not json"))
    link.poll()
    assert got == [{"command": "acknowledge"}]


# ------------------------------------------------------------- provisioning
def test_provisioning_helpers(tmp_path):
    assert provisioning.ap_name("demo-00a1") == "StillHot-00A1"
    assert provisioning.qr_payload("demo-0001", "ABCD-2345") == "stillhot://claim?d=demo-0001&c=ABCD-2345"
    form = provisioning.parse_form("ssid=My+Home%21&password=p%40ss%3Dword")
    assert form == {"ssid": "My Home!", "password": "p@ss=word"}
    secrets = provisioning.merge_secrets({"device_id": "demo-0001", "mqtt_host": "broker"}, form)
    assert secrets["wifi_ssid"] == "My Home!" and secrets["mqtt_host"] == "broker"
    with pytest.raises(ValueError):
        provisioning.merge_secrets({}, {"ssid": "  "})
    path = tmp_path / "secrets.json"
    provisioning.save(str(path), secrets)
    assert json.loads(path.read_text())["device_id"] == "demo-0001"
    assert "<form" in provisioning.FORM


# ---------------------------------------------------------------------- app
def _run_app(vector_id, usb=True, link_fail=False):
    v = next(x for x in VECTORS if x["id"] == vector_id)
    hw = FakeHW(v["samples"], usb=usb)
    link, client = _link()
    if link_fail:
        client.fail_connect = True
    link.connect()
    clock = [0]
    app = StillHotApp("demo-0001", hw, link, lambda: clock[0], config=v["config"], randbytes=lambda n: b"\x01" * n)
    outs = []
    for i, s in enumerate(v["samples"]):
        hw.script.i = i
        clock[0] = s["t"]
        if s.get("command"):
            app.on_command({"command": s["command"]})
        outs.append(app.step())
    return v, app, hw, link, client, outs


def test_app_replays_walked_away_and_left_and_publishes_schema_valid_payloads():
    from jsonschema import Draft202012Validator
    from referencing import Registry, Resource

    v, app, hw, link, client, outs = _run_app("04-walked-away-and-left")
    states = []
    for o in outs:
        if not states or states[-1] != o["state"]:
            states.append(o["state"])
    assert states == [s for _, s in v["expect"]["states"]]
    assert hw.buzzer.starts == 1 and hw.buzzer.active is False  # chimed once, stopped when resolved
    schema_dir = os.path.join(ROOT, "shared", "schemas")
    docs = {k: json.load(open(os.path.join(schema_dir, k + ".schema.json"))) for k in ("telemetry", "event", "status")}
    reg = Registry()
    for k, d in docs.items():
        reg = reg.with_resource(k + ".schema.json", Resource.from_contents(d)).with_resource(d["$id"], Resource.from_contents(d))
    validators = {k: Draft202012Validator(d, registry=reg) for k, d in docs.items()}
    kinds = {"telemetry": 0, "event": 0, "status": 0}
    for topic, msg, _retain in client.published:
        kind = topic.rsplit("/", 1)[1]
        errors = list(validators[kind].iter_errors(json.loads(msg)))
        assert errors == [], (kind, msg, errors[:1])
        kinds[kind] += 1
    assert kinds["telemetry"] == len(v["samples"]) and kinds["event"] > 0 and kinds["status"] >= 1
    action_types = [json.loads(m)["type"] for t, m, _ in client.published if t.endswith("/event") and json.loads(m)["kind"] == "action"]
    assert action_types == [a["type"] for a in v["expect"]["actions"]]
    seqs = [json.loads(m)["seq"] for t, m, _ in client.published if not t.endswith("/status")]
    assert seqs == sorted(seqs) and len(set(seqs)) == len(seqs)


def test_app_offline_queues_events_and_marks_family_actions():
    v, app, hw, link, client, outs = _run_app("11-wifi-loss-during-alert", link_fail=True)
    # The link never connected: nothing published, events/status queued, link_up False reached the detector.
    assert client.published == []
    queued = [p for k, p, _ in link.outbox if k == "event"]
    assert queued and all(p["data"] is not None for p in queued)


def test_family_command_and_test_alert():
    v, app, hw, link, client, outs = _run_app("01-normal-cooking")
    app.on_command({"command": "test_alert"})
    assert hw.buzzer.active is True
    app.on_command({"command": "identify"})
    assert hw.led.state == "LOCAL_ALERT"
    app.on_command({"command": "calling"})
    assert app.pending_command == "calling"
    hw.script.i = 0
    out = app.step()
    assert app.pending_command is None and {"t": out["t"], "type": "command_ignored", "kind": "calling"} in out["events"]


def test_deep_sleep_only_on_battery_when_calm_and_state_survives():
    v, app, hw, link, client, outs = _run_app("05-oven-door-open", usb=True)
    assert app.should_deep_sleep() is False  # USB: always awake
    hw.battery.usb = False
    assert app.should_deep_sleep() is True
    ms = app.prepare_sleep(60)
    assert ms == 60000 and app.rtc["boot_id"] == app.boot_id and app.rtc["seq"] == app.seq
    woke = StillHotApp("demo-0001", hw, link, lambda: 0, rtc=dict(app.rtc))
    assert woke.boot_id == app.boot_id and woke.seq == app.seq and woke.now() == app.rtc["t"]
    assert json.loads(app.rtc_blob())["boot_id"] == app.boot_id


def test_no_deep_sleep_while_hot_or_alerting():
    v, app, hw, link, client, outs = _run_app("13-pet-passing", usb=False)
    assert outs[-1]["hot"] is True and app.should_deep_sleep() is False


def test_unplugging_publishes_status_immediately():
    v, app, hw, link, client, outs = _run_app("05-oven-door-open", usb=True)
    before = sum(1 for t, *_ in client.published if t.endswith("/status"))
    hw.battery.usb = False
    app.step()
    statuses = [json.loads(m) for t, m, _ in client.published if t.endswith("/status")]
    assert len(statuses) == before + 1 and statuses[-1]["unplugged"] is True and statuses[-1]["power"] == "battery"


def test_boot_id_is_hex():
    assert new_boot_id(lambda n: bytes(range(n))) == "000102030405"
