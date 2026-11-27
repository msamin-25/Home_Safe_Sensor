"""StillHot parametric enclosure (CadQuery).

Builds every part of the device as its own solid, exports STL per part (for
the web hardware explorer's exploded view), a STEP assembly, and a JSON
manifest linking each part to its BOM lines.

    python hardware/enclosure/enclosure.py            # → hardware/enclosure/out/
    python hardware/enclosure/enclosure.py --tilt 20  # change the sensor window angle

Coordinates (mm): z = 0 is the face pointing DOWN at the cooktop, z = H is the
face that sticks to the underside of the range hood. +y is the front (towards
the person cooking). Dimensions are a first prototype, not a production design.
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
from dataclasses import asdict, dataclass
from pathlib import Path

import cadquery as cq

HERE = Path(__file__).resolve().parent
OUT = HERE / "out"
WEB_MODELS = HERE.parents[1] / "frontend" / "public" / "models"


@dataclass(frozen=True)
class Params:
    length: float = 86.0  # x
    width: float = 54.0  # y
    height: float = 26.0  # z, shell + base
    wall: float = 2.2
    corner_r: float = 10.0
    bottom_fillet: float = 3.0
    base_t: float = 3.5  # adhesive base plate thickness
    lip_h: float = 2.0  # base lip that seats inside the shell
    clearance: float = 0.25
    # sensor window: MLX90614 TO-39 can (Ø9.2) behind an angled aperture
    sensor_x: float = 20.0
    sensor_window_d: float = 10.4
    sensor_tilt_deg: float = 15.0  # window axis tilted toward the front (+y)
    pir_x: float = -18.0
    pir_lens_d: float = 11.0
    led_d: float = 3.2
    button_d: float = 14.0
    vent_count: int = 5
    vent_w: float = 2.0
    vent_h: float = 12.0
    usb_w: float = 9.6
    usb_h: float = 3.6
    battery_door_w: float = 50.0
    battery_door_h: float = 15.0
    adhesive_pad_l: float = 60.0
    adhesive_pad_w: float = 36.0
    adhesive_recess: float = 0.8

    @property
    def shell_h(self) -> float:
        return self.height - self.base_t


def rounded_box(length: float, width: float, height: float, r: float) -> cq.Workplane:
    return cq.Workplane("XY").rect(length, width).extrude(height).edges("|Z").fillet(r)


def tilted_cylinder(p: Params, x: float, d: float, length: float) -> cq.Solid:
    """Cylinder through the bottom wall, axis tilted toward +y by the sensor angle."""
    t = math.radians(p.sensor_tilt_deg)
    direction = cq.Vector(0, math.sin(t), -math.cos(t))
    start = cq.Vector(x, 0, p.wall + 6) - direction * 0  # start above the floor, inside
    return cq.Solid.makeCylinder(d / 2, length, start, direction)


def build_shell(p: Params) -> cq.Workplane:
    body = rounded_box(p.length, p.width, p.shell_h, p.corner_r)
    body = body.edges("<Z").fillet(p.bottom_fillet)
    body = body.faces(">Z").shell(-p.wall)
    # sensor window (angled) and PIR lens opening in the bottom face
    body = body.cut(cq.Workplane().add(tilted_cylinder(p, p.sensor_x, p.sensor_window_d, 20)))
    body = body.cut(cq.Workplane("XY").center(p.pir_x, 0).circle(p.pir_lens_d / 2).extrude(p.wall * 3, both=True))
    body = body.cut(cq.Workplane("XY").center(0, p.width / 2 - 9).circle(p.led_d / 2).extrude(p.wall * 3, both=True))
    # "I'm here" button on the front face
    body = body.cut(
        cq.Workplane("XZ", origin=(0, p.width / 2, 0)).center(0, p.shell_h / 2).circle(p.button_d / 2).extrude(-p.wall * 3)
    )
    # side vents (−x face): heat from the stove rises past the device
    pitch = 5.0
    for i in range(p.vent_count):
        y = (i - (p.vent_count - 1) / 2) * pitch
        body = body.cut(
            cq.Workplane("XY")
            .box(p.wall * 4, p.vent_w, p.vent_h)
            .translate((-p.length / 2, y, p.shell_h / 2))
        )
    # USB-C on the +x face
    body = body.cut(cq.Workplane("XY").box(p.wall * 4, p.usb_w, p.usb_h).translate((p.length / 2, 0, 7)))
    # battery door opening on the back face (−y)
    body = body.cut(
        cq.Workplane("XY")
        .box(p.battery_door_w, p.wall * 4, p.battery_door_h)
        .translate((-4, -p.width / 2, p.shell_h / 2 + 0.5))
    )
    return body


def build_base(p: Params) -> cq.Workplane:
    plate = rounded_box(p.length, p.width, p.base_t, p.corner_r).translate((0, 0, p.shell_h))
    inner_l = p.length - 2 * (p.wall + p.clearance)
    inner_w = p.width - 2 * (p.wall + p.clearance)
    lip = (
        rounded_box(inner_l, inner_w, p.lip_h, max(1.0, p.corner_r - p.wall))
        .faces(">Z")
        .shell(-1.6)
        .translate((0, 0, p.shell_h - p.lip_h))
    )
    base = plate.union(lip)
    recess = (
        cq.Workplane("XY")
        .rect(p.adhesive_pad_l, p.adhesive_pad_w)
        .extrude(p.adhesive_recess)
        .edges("|Z")
        .fillet(4)
        .translate((0, 0, p.height - p.adhesive_recess))
    )
    return base.cut(recess)


def build_button(p: Params) -> cq.Workplane:
    stem = cq.Workplane("XZ", origin=(0, p.width / 2 + 2.5, 0)).center(0, p.shell_h / 2).circle(p.button_d / 2 - p.clearance).extrude(6)
    flange = cq.Workplane("XZ", origin=(0, p.width / 2 - 3.5, 0)).center(0, p.shell_h / 2).circle(p.button_d / 2 + 1.8).extrude(1.2)
    return stem.union(flange)


def build_battery_door(p: Params) -> cq.Workplane:
    door = cq.Workplane("XY").box(p.battery_door_w - 2 * p.clearance, p.wall, p.battery_door_h - 2 * p.clearance)
    tab = cq.Workplane("XY").box(8, 1.6, 4).translate((p.battery_door_w / 2 - 8, -1.5, 0))
    return door.union(tab).translate((-4, -p.width / 2 + p.wall / 2, p.shell_h / 2 + 0.5))


def build_pcb(p: Params) -> cq.Workplane:
    board_z = p.shell_h - p.lip_h - 6.0
    board = cq.Workplane("XY").box(76, 44, 1.6).translate((0, 2, board_z))
    module = cq.Workplane("XY").box(13.2, 16.6, 2.4).translate((-2, 10, board_z + 2.0))
    usb = cq.Workplane("XY").box(7.4, 9.0, 3.2).translate((p.length / 2 - 6, 0, 7))
    return board.union(module).union(usb)


def build_sensor(p: Params) -> cq.Workplane:
    t = math.radians(p.sensor_tilt_deg)
    direction = cq.Vector(0, math.sin(t), -math.cos(t))
    top = cq.Vector(p.sensor_x, 0, p.wall + 9.5)
    can = cq.Solid.makeCylinder(4.6, 6.5, top, direction)
    flange = cq.Solid.makeCylinder(5.4, 0.8, top, direction)
    return cq.Workplane().add(can).union(cq.Workplane().add(flange))


def build_pir(p: Params) -> cq.Workplane:
    body = cq.Workplane("XY").center(p.pir_x, 0).circle(5.0).extrude(6).translate((0, 0, p.wall))
    dome = cq.Workplane("XY").sphere(p.pir_lens_d / 2 - 0.4).translate((p.pir_x, 0, p.wall + 0.6))
    keep = cq.Workplane("XY").box(20, 20, 20).translate((p.pir_x, 0, p.wall + 0.6 - 10))
    return body.union(dome.intersect(keep))


def build_buzzer(p: Params) -> cq.Workplane:
    return cq.Workplane("XY").center(-28, 12).circle(6).extrude(6).translate((0, 0, p.shell_h - p.lip_h - 14))


def build_light_pipe(p: Params) -> cq.Workplane:
    return cq.Workplane("XY").center(0, p.width / 2 - 9).circle(p.led_d / 2 - p.clearance).extrude(9).translate((0, 0, p.wall * 0.4))


def build_batteries(p: Params) -> cq.Workplane:
    cells = cq.Workplane("XY")
    for dz in (-2.8, 2.8):
        cell = cq.Solid.makeCylinder(5.25, 44.5, cq.Vector(-26, -p.width / 2 + 9, p.shell_h / 2 + dz), cq.Vector(1, 0, 0))
        cells = cells.add(cell)
    return cells.combine()


PARTS = [
    # id, builder, colour, explode offset (mm), BOM part_ids, label, role
    ("base", build_base, "#d8cfc0", (0, 0, 46), ["mount"], "Adhesive tilt base",
     "Sticks under the range hood with a heat-rated pad. The device clicks into it at a set angle and slides out for battery swaps, no tools."),
    ("pcb", build_pcb, "#2f6b5f", (0, 0, 24), ["mcu", "ldo", "boost", "power_path", "usb_c", "passives", "pcb", "assembly"],
     "Main board", "ESP32-C3 Wi-Fi module running the shared detector, plus power: USB-C in, 3.3 V regulator and battery switchover."),
    ("buzzer", build_buzzer, "#3a3129", (0, 0, 34), ["buzzer"], "Chime",
     "A small piezo for the gentle kitchen chime. It stops after 10 minutes and leaves the light blinking."),
    ("batteries", build_batteries, "#c9a66b", (0, -34, 6), ["batteries", "batt_holder"], "Backup batteries",
     "2×AAA alkaline cells keep StillHot running in a power cut or when unplugged. No lithium cell above a stove."),
    ("battery_door", build_battery_door, "#efe8dc", (0, -52, 0), ["batt_holder"], "Battery door",
     "Snap-fit door on the back, opened by hand."),
    ("shell", build_shell, "#f4efe7", (0, 0, 0), ["enclosure", "gasket"], "Shell",
     "The body facing the cooktop: an angled sensor window, PIR lens opening, side vents for heat and a front button."),
    ("sensor", build_sensor, "#8a8f98", (0, 0, -26), ["ir_sensor"], "IR temperature sensor",
     "A single-pixel infrared thermometer (MLX90614-class, 35° view) that reads the cooktop's heat from above, tilted toward the burners."),
    ("pir", build_pir, "#fbfaf7", (0, 0, -26), ["pir"], "Motion sensor",
     "PIR motion sensor behind a Fresnel lens: notices someone moving in the kitchen. No camera."),
    ("light_pipe", build_light_pipe, "#9be0d6", (0, 0, -20), ["led"], "Status light",
     "A light pipe from the bi-colour LED: calm green, amber while cooking, red blink when chiming."),
    ("button", build_button, "#1f5f5b", (0, 30, 0), ["button"], "“I'm here” button",
     "One big button on the front. Pressing it tells StillHot someone is in the kitchen."),
]


def build_all(p: Params) -> dict[str, cq.Workplane]:
    return {pid: builder(p) for pid, builder, *_ in PARTS}


def export(p: Params, out: Path = OUT, web: Path | None = WEB_MODELS) -> list[Path]:
    out.mkdir(parents=True, exist_ok=True)
    parts = build_all(p)
    written: list[Path] = []
    assy = cq.Assembly(name="stillhot")
    manifest = {"units": "mm", "params": asdict(p), "parts": []}
    for pid, _builder, colour, explode, bom, label, role in PARTS:
        wp = parts[pid]
        stl = out / f"{pid}.stl"
        cq.exporters.export(wp, str(stl), tolerance=0.05, angularTolerance=0.2)
        written.append(stl)
        assy.add(wp, name=pid, color=cq.Color(colour))
        bb = wp.val().BoundingBox()
        manifest["parts"].append({
            "id": pid, "file": f"{pid}.stl", "color": colour, "explode": list(explode), "bom": bom,
            "label": label, "role": role,
            "bbox_mm": [round(bb.xlen, 1), round(bb.ylen, 1), round(bb.zlen, 1)],
        })
    step = out / "stillhot_assembly.step"
    assy.export(str(step))
    written.append(step)
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    written.append(out / "manifest.json")
    if web is not None:
        web.mkdir(parents=True, exist_ok=True)
        for f in written:
            if f.suffix in (".stl", ".json"):
                shutil.copy2(f, web / f.name)
    return written


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--tilt", type=float, default=Params.sensor_tilt_deg, help="sensor window tilt, degrees")
    ap.add_argument("--no-web", action="store_true", help="don't copy STLs into frontend/public/models")
    args = ap.parse_args()
    p = Params(sensor_tilt_deg=args.tilt)
    for f in export(p, web=None if args.no_web else WEB_MODELS):
        print("wrote", f.relative_to(HERE.parents[1]))


if __name__ == "__main__":
    main()
