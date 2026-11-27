"""Developer CLI.

python -m app.cli sim [--api URL] [--speed 20]   # three looping virtual households (make sim)
python -m app.cli openapi [--out PATH]           # export the OpenAPI document (docs/api)
python -m app.cli vapid                          # generate Web Push VAPID keys for .env
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from app.seed import DEMO_EMAIL, DEMO_HOUSEHOLDS, DEMO_PASSWORD


def cmd_sim(api: str, speed: float) -> int:
    import httpx

    try:
        r = httpx.post(
            f"{api}/api/auth/login", json={"email": DEMO_EMAIL, "password": DEMO_PASSWORD}, timeout=5
        )
    except httpx.HTTPError:
        print(f"Backend not reachable at {api}. Start it first with `make dev` (or `make backend`).")
        return 1
    if r.status_code != 200:
        print("Demo login failed; is STILLHOT_SEED_DEMO enabled?", r.text)
        return 1
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    httpx.put(f"{api}/api/sim/time-scale", json={"time_scale": speed}, headers=h).raise_for_status()
    households = {x["name"]: x["id"] for x in httpx.get(f"{api}/api/households", headers=h).json()}
    for spec in DEMO_HOUSEHOLDS:
        hid = households.get(str(spec["name"]))
        if hid is None:
            continue
        devices = httpx.get(f"{api}/api/households/{hid}/devices", headers=h).json()
        if not devices:
            continue
        playlist = ",".join(spec["playlist"])
        httpx.post(
            f"{api}/api/sim/devices/{devices[0]['id']}/scenario",
            json={"scenario": playlist, "loop": True},
            headers=h,
        ).raise_for_status()
        print(f"  {spec['name']:<26} looping: {playlist}")
    print(f"Three simulated households are running at {speed:g}x. Open http://localhost:5173/app")
    print("(sign in: amina@example.com / stillhot-demo). Everything here is simulated.")
    return 0


def cmd_openapi(out: Path) -> int:
    from app.main import create_app

    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(create_app().openapi(), indent=2) + "\n")
    print(f"wrote {out}")
    return 0


def _b64(raw: bytes) -> str:
    import base64

    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def cmd_vapid() -> int:
    from cryptography.hazmat.primitives import serialization
    from py_vapid import Vapid01

    v = Vapid01()
    v.generate_keys()
    raw_pub = v.public_key.public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    priv = v.private_key.private_numbers().private_value.to_bytes(32, "big")
    print(f"STILLHOT_VAPID_PUBLIC_KEY={_b64(raw_pub)}")
    print(f"STILLHOT_VAPID_PRIVATE_KEY={_b64(priv)}")
    return 0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="python -m app.cli")
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("sim")
    s.add_argument("--api", default="http://localhost:8000")
    s.add_argument("--speed", type=float, default=20.0)
    o = sub.add_parser("openapi")
    o.add_argument(
        "--out", type=Path, default=Path(__file__).resolve().parents[2] / "docs" / "api" / "openapi.json"
    )
    sub.add_parser("vapid")
    args = p.parse_args(argv)
    if args.cmd == "sim":
        return cmd_sim(args.api, args.speed)
    if args.cmd == "openapi":
        return cmd_openapi(args.out)
    return cmd_vapid()


if __name__ == "__main__":
    sys.exit(main())
