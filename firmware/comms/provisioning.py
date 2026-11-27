"""First-boot provisioning: soft access point + QR code.

The sticker's QR encodes `stillhot://claim?d=<device_id>&c=<claim_code>` (the
family app claims the device with it) and the device advertises the Wi-Fi
network `StillHot-XXXX`. Joining it opens a one-field form for the home Wi-Fi.
A BLE (Improv-style) path is the alternative for phones that block captive
portals; it shares the same `merge_secrets` contract.

The LTE-M variant (alert plan) skips this entirely: it connects over cellular.
"""

from compat import json

FORM = (
    "<!doctype html><meta name=viewport content='width=device-width'>"
    "<style>body{font:20px system-ui;margin:2rem;max-width:30rem}input,button{font:inherit;padding:.6rem;width:100%;margin:.4rem 0}</style>"
    "<h1>StillHot Wi-Fi</h1><p>Enter your home Wi-Fi. StillHot never touches the stove.</p>"
    "<form method=post><label>Network name<input name=ssid required></label>"
    "<label>Password<input name=password type=password></label><button>Connect</button></form>"
)


def ap_name(device_id):
    return "StillHot-" + device_id.replace("-", "")[-4:].upper()


def qr_payload(device_id, claim_code):
    return "stillhot://claim?d=%s&c=%s" % (device_id, claim_code)


def _unquote(s):
    s = s.replace("+", " ")
    out = ""
    i = 0
    while i < len(s):
        if s[i] == "%" and i + 2 < len(s):
            try:
                out += chr(int(s[i + 1 : i + 3], 16))
                i += 3
                continue
            except ValueError:
                pass
        out += s[i]
        i += 1
    return out


def parse_form(body):
    fields = {}
    for pair in body.split("&"):
        if "=" in pair:
            k, v = pair.split("=", 1)
            fields[_unquote(k)] = _unquote(v)
    return fields


def merge_secrets(factory, form):
    """Factory data (device id, token, broker) + the user's Wi-Fi → secrets.json."""
    ssid = form.get("ssid", "").strip()
    if not ssid:
        raise ValueError("network name required")
    secrets = dict(factory)
    secrets["wifi_ssid"] = ssid
    secrets["wifi_password"] = form.get("password", "")
    return secrets


def save(path, secrets):
    with open(path, "w") as f:
        f.write(json.dumps(secrets))


def serve(factory, secrets_path, network_mod=None, socket_mod=None):  # pragma: no cover - needs a radio
    """Run the soft AP + form until credentials arrive, then return them."""
    if network_mod is None:
        import network as network_mod  # type: ignore
    if socket_mod is None:
        import socket as socket_mod
    ap = network_mod.WLAN(network_mod.AP_IF)
    ap.active(True)
    ap.config(essid=ap_name(factory["device_id"]))
    s = socket_mod.socket()
    s.setsockopt(socket_mod.SOL_SOCKET, socket_mod.SO_REUSEADDR, 1)
    s.bind(("0.0.0.0", 80))
    s.listen(1)
    while True:
        conn, _ = s.accept()
        req = conn.recv(2048).decode()
        if req.startswith("POST"):
            body = req.split("\r\n\r\n", 1)[-1]
            try:
                secrets = merge_secrets(factory, parse_form(body))
            except ValueError:
                conn.send(b"HTTP/1.0 400 Bad Request\r\n\r\nNetwork name required")
                conn.close()
                continue
            save(secrets_path, secrets)
            conn.send(b"HTTP/1.0 200 OK\r\nContent-Type: text/html\r\n\r\n<h1>Thanks! StillHot is connecting.</h1>")
            conn.close()
            ap.active(False)
            return secrets
        conn.send(b"HTTP/1.0 200 OK\r\nContent-Type: text/html\r\n\r\n" + FORM.encode())
        conn.close()
