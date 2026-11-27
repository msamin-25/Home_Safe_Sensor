"""Generate docs/api/README.md (API reference) from docs/api/openapi.json.

The OpenAPI document itself is generated from the FastAPI app
(`python -m app.cli openapi`); `make openapi` runs both steps.
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = ROOT / "docs" / "api" / "openapi.json"
OUT = ROOT / "docs" / "api" / "README.md"


def ref_name(schema):
    if not schema:
        return ""
    if "$ref" in schema:
        return "`" + schema["$ref"].rsplit("/", 1)[-1] + "`"
    if schema.get("type") == "array" and "items" in schema:
        return "list of " + ref_name(schema["items"])
    if "anyOf" in schema:
        return " or ".join(ref_name(s) or s.get("type", "") for s in schema["anyOf"])
    return schema.get("type", "")


def main():
    spec = json.loads(SPEC.read_text())
    by_tag = {}
    for path, ops in spec["paths"].items():
        for method, op in ops.items():
            tag = (op.get("tags") or ["other"])[0]
            body = ref_name(op.get("requestBody", {}).get("content", {}).get("application/json", {}).get("schema"))
            ok = next((r for code, r in op.get("responses", {}).items() if code.startswith("2")), {})
            resp = ref_name(ok.get("content", {}).get("application/json", {}).get("schema"))
            params = ", ".join(p["name"] for p in op.get("parameters", []) if p.get("in") == "query")
            by_tag.setdefault(tag, []).append((method.upper(), path, op.get("summary", ""), body, resp, params))
    lines = [
        "# StillHot API reference",
        "",
        "Generated from [`openapi.json`](openapi.json) by `scripts/gen_api_docs.py` (`make openapi`).",
        "Interactive docs: run the backend and open http://localhost:8000/docs.",
        "",
        "Authentication: `Authorization: Bearer <token>` from `POST /api/auth/login`, or a simulator sandbox token from",
        "`POST /api/sim/sessions`. Devices use `Authorization: Device <token>` on `POST /api/ingest`. Every household route",
        "is scoped to the caller's membership and returns 404 for anything else.",
        "",
        "Live feed: `WS /ws/households/{id}?token=...` sends `device_state`, `device`, `event`, `alert`, `notification`, `ping`.",
        "",
    ]
    for tag in sorted(by_tag):
        lines += [f"## {tag}", "", "| Method | Path | Summary | Body | Response | Query |", "| --- | --- | --- | --- | --- | --- |"]
        for m, p, s, b, r, q in sorted(by_tag[tag], key=lambda x: (x[1], x[0])):
            lines.append(f"| {m} | `{p}` | {s} | {b} | {r} | {q} |")
        lines.append("")
    lines += ["## Schemas", ""]
    for name in sorted(spec.get("components", {}).get("schemas", {})):
        props = spec["components"]["schemas"][name].get("properties", {})
        lines.append(f"- **{name}**: " + ", ".join(f"`{k}`" for k in props))
    OUT.write_text("\n".join(lines) + "\n")
    print(f"wrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
