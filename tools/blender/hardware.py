"""Solar trackers and field sensors.

A row of panels is a repeated `bay`: two modules side by side, 4.6 m across the row and 1.176 m
along it. The bay turns with the tracker, so its origin is the centre of the rotation axis.
In Blender's axes the row runs along Y (north to south) and the modules face +Z.
"""

import math
import random

from kit import Kit

BAY = 40 / 34
WIDTH = 4.6
#: Height of the glass above the rotation axis.
DECK = 0.16

ALU = "#c9ced2"
ZINC = "#a9b0b4"
DARK = "#23272c"


def bay(d):
    k = Kit(f"bay_{d}")
    w, l, t = WIDTH / 2 - 0.05, BAY - 0.022, 0.035
    for s in (-1, 1):
        cx = s * (WIDTH / 4 + 0.006)
        z = DECK
        # Glass. U runs across the row, V along it, so the cell picture always sits the same way.
        verts = [(cx - w / 2 + 0.011, -l / 2 + 0.011, z), (cx + w / 2 - 0.011, -l / 2 + 0.011, z),
                 (cx + w / 2 - 0.011, l / 2 - 0.011, z), (cx - w / 2 + 0.011, l / 2 - 0.011, z)]
        uv = [(0, 0), (1, 0), (1, 1), (0, 1)]
        k.add(verts, [[0, 1, 2, 3]], "cells", "#ffffff", 0, uv, False)
        if d == 2:
            # Set well below the glass, or the two would flicker through each other from afar.
            k.box((w, l, 0.02), (cx, 0, z - 0.035), "#b9c0c6", "metal", bevel=0)
            continue
        # The back of the module: the cells show through the glass on this side too.
        back = [(x, y, z - 0.007) for x, y, _ in verts]
        k.add(back, [[3, 2, 1, 0]], "cellsBack", "#ffffff", 0, uv, False)

        # Aluminium frame: a wall all round with a return lip underneath.
        seg = 1 if d == 0 else 0
        b = 0.0015 if d == 0 else 0
        for e in (-1, 1):
            k.box((w, 0.011, t), (cx, e * (l / 2 - 0.0055), z - t / 2 + 0.003), ALU, "metal", bevel=b, seg=seg)
            k.box((0.011, l - 0.022, t), (cx + e * (w / 2 - 0.0055), 0, z - t / 2 + 0.003), ALU, "metal",
                  bevel=b, seg=seg)
            if d == 0:
                k.box((w - 0.03, 0.028, 0.002), (cx, e * (l / 2 - 0.024), z - t + 0.004), ALU, "metal", bevel=0)
                k.box((0.028, l - 0.03, 0.002), (cx + e * (w / 2 - 0.024), 0, z - t + 0.004), ALU, "metal", bevel=0)
        if d == 1:
            k.box((0.09, 0.3, 0.02), (cx, 0, z - 0.02), DARK, "plastic", bevel=0)
            continue

        # Three small junction boxes along the middle, joined by leads with plug connectors.
        for y in (-0.36, 0, 0.36):
            k.box((0.075, 0.062, 0.018), (cx, y, z - 0.017), DARK, "plastic", bevel=0.004, seg=2)
            k.box((0.05, 0.036, 0.004), (cx, y, z - 0.028), "#33383f", "plastic", bevel=0.0015, seg=1)
        k.tube([(cx, 0.385, z - 0.02), (cx - s * 0.12, 0.45, z - 0.05), (cx - s * 0.42, 0.40, z - 0.075),
                (s * 0.34, 0.16, z - 0.085), (s * 0.12, 0.0, z - 0.17)], 0.0035, "#15171a", "rubber", 5, 4)
        k.tube([(cx, -0.385, z - 0.02), (cx - s * 0.1, -0.44, z - 0.045), (cx - s * 0.4, -0.38, z - 0.07),
                (s * 0.36, -0.2, z - 0.08), (s * 0.12, -0.05, z - 0.17)], 0.0035, "#7d1f1c", "rubber", 5, 4)
        k.cyl(0.009, 0.07, (cx - s * 0.42, 0.40, z - 0.075), "#1b1d20", "plastic", (90, 0, s * 55), sides=10, bevel=0.002, seg=1)
        k.box((0.05, 0.032, 0.001), (cx + s * 0.35, 0.2, z - 0.0085), "#f2f3f2", "plastic", bevel=0)

        # Mid clamps holding the frame to the purlin.
        for x in (-0.62, 0.62):
            k.box((0.05, 0.034, 0.006), (cx + x, l / 2 + 0.011, z + 0.005), ALU, "metal", bevel=0.0015, seg=1)
            k.cyl(0.0055, 0.008, (cx + x, l / 2 + 0.011, z + 0.012), "#8c9296", "metal", sides=6)

    if d == 2:
        return k.build(weighted=False, ao=0.0, ground=False)

    # Purlin: a hat-shaped steel rail under the joint between bays, tied to the tube.
    y = BAY / 2
    top = DECK - 0.036
    for e in (-1, 1):
        k.box((WIDTH - 0.5, 0.003, 0.05), (0, y + e * 0.022, top - 0.027), ZINC, "metal", bevel=0)
        k.box((WIDTH - 0.5, 0.026, 0.003), (0, y + e * 0.034, top - 0.002), ZINC, "metal", bevel=0)
    k.box((WIDTH - 0.5, 0.047, 0.003), (0, y, top - 0.052), ZINC, "metal", bevel=0)
    if d == 0:
        # U-bolt that clamps the purlin to the round torque tube.
        for e in (-1, 1):
            k.torus(0.083, 0.006, (0, y + e * 0.03, 0), "#8c9296", "metal", (90, 0, 0), 20, 6, 360)
            for x in (-0.083, 0.083):
                k.cyl(0.006, 0.09, (x, y + e * 0.03, 0.045), "#8c9296", "metal", sides=6)
                k.cyl(0.011, 0.009, (x, y + e * 0.03, 0.074), "#777d81", "metal", sides=6)
        # Hangers and the string cable that runs along the tube.
        k.tube([(0.10, -BAY / 2, -0.055), (0.105, -BAY / 4, -0.075), (0.105, BAY / 4, -0.075), (0.10, BAY / 2, -0.055)],
               0.008, "#17191c", "rubber", 6, 4)
        k.tube([(0.115, -BAY / 2, -0.045), (0.125, 0, -0.068), (0.115, BAY / 2, -0.045)], 0.006, "#7d1f1c", "rubber", 6, 5)
        k.box((0.06, 0.012, 0.004), (0.095, 0, -0.04), "#e8e8e4", "plastic", bevel=0)
    # Torque tube: slightly longer than the bay, so neighbours overlap without a gap.
    k.cyl(0.073, BAY + 0.002, (0, 0, 0), ZINC, "metal", (90, 0, 0), sides=28 if d == 0 else 12)
    return k.build(ao=0.75 if d == 0 else 0.5, ground=False, ao_distance=0.25)


def tube_end():
    """Cap for both ends of the torque tube."""
    k = Kit("tubeEnd")
    k.cyl(0.076, 0.03, (0, 0, 0), "#1d2023", "plastic", (90, 0, 0), sides=24, bevel=0.006)
    return k.build(ground=False, ao=0)


def h_beam(k, height, base, r=0.07, seg=1):
    """Galvanised H-section pile. Flanges face east and west."""
    mid = base + height / 2
    b = 0.002 if seg else 0
    k.box((0.007, 0.13, height), (-r, 0, mid), ZINC, "metal", bevel=b, seg=seg)
    k.box((0.007, 0.13, height), (r, 0, mid), ZINC, "metal", bevel=b, seg=seg)
    k.box((r * 2, 0.006, height), (0, 0, mid), "#9aa1a5", "metal", bevel=0)


def bearing(k, z):
    """Saddle, split ring and slide bushing that carry the turning tube."""
    k.box((0.19, 0.15, 0.012), (0, 0, z - 0.155), ZINC, "metal", bevel=0.003)
    for x in (-0.05, 0.05):
        k.box((0.01, 0.12, 0.09), (x, 0, z - 0.11), ZINC, "metal", bevel=0.002)
    k.torus(0.098, 0.014, (0, 0, z), "#b7bdc1", "metal", (90, 0, 0), 36, 10)
    k.torus(0.083, 0.012, (0, 0, z), "#1b1d20", "plastic", (90, 0, 0), 36, 8)
    for x in (-0.12, 0.12):
        k.box((0.05, 0.045, 0.012), (x, 0, z), "#b7bdc1", "metal", bevel=0.003)
        for y in (-0.012, 0.012):
            k.cyl(0.009, 0.03, (x, y, z), "#777d81", "metal", sides=6)
    for x in (-0.07, 0.07):
        for y in (-0.04, 0.04):
            k.cyl(0.011, 0.012, (x, y, z - 0.143), "#777d81", "metal", sides=6)


def footing(k, detail):
    if detail:
        k.cyl(0.24, 0.12, (0, 0, 0.02), "#b1aca2", "concrete", r2=0.22, sides=28, bevel=0.012)
    else:
        k.cyl(0.24, 0.12, (0, 0, 0.02), "#b1aca2", "concrete", r2=0.22, sides=10)


def post(hub, d):
    """A pile whose bearing centre sits at height 0, so one model fits every hub height.

    The shaft is made 1 m long and stretched by the web app; see `postShaft`.
    """
    k = Kit(f"postHead_{d}")
    if d == 0:
        bearing(k, 0)
    else:
        k.box((0.2, 0.12, 0.3), (0, 0, -0.06), ZINC, "metal", bevel=0)
    return k.build(ground=False, ao=0.8 if d == 0 else 0, ao_distance=0.2, weighted=d == 0)


def post_shaft(d):
    k = Kit(f"postShaft_{d}")
    h_beam(k, 1.0, 0.0, seg=1 if d == 0 else 0)
    return k.build(ground=False, ao=0.6 if d == 0 else 0, ao_distance=0.12)


def post_foot(d):
    k = Kit(f"postFoot_{d}")
    footing(k, d == 0)
    if d == 0:
        k.box((0.012, 0.09, 0.13), (0.081, 0, 0.42), "#e9b93a", "paint", bevel=0.002)
        k.tube([(0.09, 0.05, 0.9), (0.095, 0.055, 0.5), (0.10, 0.07, 0.12), (0.16, 0.16, 0.05), (0.2, 0.22, -0.03)],
               0.006, "#3f7d3a", "rubber", 6, 4)
    return k.build(ao=0.8, ao_distance=0.3)


def drive():
    """Slew drive with its motor and control box, on the middle post of each row."""
    k = Kit("drive")
    k.cyl(0.19, 0.12, (0, 0, 0), "#8f979c", "metal", (90, 0, 0), sides=40, bevel=0.012)
    k.cyl(0.205, 0.035, (0, 0.06, 0), "#757d82", "metal", (90, 0, 0), sides=40, bevel=0.006)
    k.cyl(0.13, 0.17, (0, 0, 0), "#6c747a", "metal", (90, 0, 0), sides=32, bevel=0.01)
    for i in range(12):
        a = i / 12 * 2 * math.pi
        k.cyl(0.011, 0.02, (math.cos(a) * 0.165, 0.083, math.sin(a) * 0.165), "#4f565b", "metal", (90, 0, 0), sides=6)
    # Worm housing below the ring, gearbox and motor to the side.
    k.box((0.34, 0.11, 0.1), (0.02, 0, -0.215), "#8f979c", "metal", bevel=0.018, seg=3)
    k.cyl(0.052, 0.14, (0.25, 0, -0.215), "#6c747a", "metal", (0, 90, 0), sides=28, bevel=0.006)
    k.cyl(0.042, 0.19, (0.41, 0, -0.215), "#2a5f8f", "paint", (0, 90, 0), sides=28, bevel=0.008)
    for i in range(10):
        a = i / 10 * 2 * math.pi
        k.box((0.15, 0.004, 0.011), (0.41, math.cos(a) * 0.046, -0.215 + math.sin(a) * 0.046), "#2a5f8f", "paint",
              (math.degrees(-a) + 90, 0, 0), bevel=0)
    k.cyl(0.046, 0.03, (0.51, 0, -0.215), "#23272c", "plastic", (0, 90, 0), sides=28, bevel=0.008)
    # Controller with its own little solar panel, antenna and cable glands.
    k.box((0.24, 0.11, 0.32), (0, -0.17, -0.62), "#dfe3e4", "plastic", bevel=0.012, seg=3)
    k.box((0.215, 0.012, 0.29), (0, -0.228, -0.62), "#eef0f0", "plastic", bevel=0.005)
    k.box((0.05, 0.006, 0.03), (0.06, -0.237, -0.54), "#1d4f7a", "plastic", bevel=0.001)
    k.cyl(0.006, 0.006, (-0.06, -0.236, -0.54), "#4fc06a", "lampGreen", (90, 0, 0), sides=12)
    for x in (-0.07, 0, 0.07):
        k.cyl(0.012, 0.03, (x, -0.17, -0.79), "#23272c", "plastic", sides=10)
    k.tube([(0.07, -0.17, -0.8), (0.12, -0.16, -0.88), (0.3, -0.08, -0.62), (0.47, -0.02, -0.38), (0.5, 0, -0.25)], 0.007,
           "#17191c", "rubber", 6, 5)
    k.tube([(-0.07, -0.17, -0.8), (-0.08, -0.15, -0.95), (-0.075, -0.05, -1.05), (-0.075, -0.02, -1.4)], 0.007, "#17191c",
           "rubber", 6, 4)
    k.rod((0.1, -0.17, -0.46), (0.1, -0.17, -0.3), 0.005, "#17191c", "plastic", sides=8)
    return k.build(ground=False, ao=0.85, ao_distance=0.2)


# ---- sensors ------------------------------------------------------------------------------


def mini_panel(k, at, tilt, w=0.34, h=0.24, turn=180):
    """Small solar panel facing south, on a bracket."""
    x, y, z = at
    a = math.radians(tilt)
    m = Kit.place(at, (tilt, 0, 0))
    k.add([m @ v for v in [__import__("mathutils").Vector(p) for p in
           [(-w / 2 + .008, -h / 2 + .008, 0.012), (w / 2 - .008, -h / 2 + .008, 0.012), (w / 2 - .008, h / 2 - .008, 0.012), (-w / 2 + .008, h / 2 - .008, 0.012)]]],
          [[0, 1, 2, 3]], "cellsSmall", "#ffffff", 0, [(0, 0), (0.5, 0), (0.5, 0.5), (0, 0.5)], False)
    k.box((w, h, 0.02), at, ALU, "metal", (tilt, 0, 0), bevel=0.003, seg=1)
    k.box((0.04, 0.12, 0.006), (x, y + 0.06, z - 0.045), ZINC, "metal", (tilt - 30, 0, 0), bevel=0.001, seg=1)


def enclosure(k, x, y, z, w=0.22, h=0.3, dp=0.12, logo="#3f7d3a"):
    k.box((w, dp, h), (x, y, z), "#e4e7e6", "plastic", bevel=0.012, seg=3)
    k.box((w - 0.02, 0.014, h - 0.02), (x, y - dp / 2 - 0.004, z), "#f1f3f2", "plastic", bevel=0.005)
    k.box((w * 0.55, 0.003, 0.035), (x, y - dp / 2 - 0.0125, z + h * 0.28), logo, "plastic", bevel=0.001, seg=1)
    k.box((w * 0.34, 0.003, 0.05), (x, y - dp / 2 - 0.0125, z + h * 0.05), "#1f2a2c", "plastic", bevel=0.001, seg=1)
    for sx in (-1, 1):
        k.box((0.012, 0.012, 0.05), (x + sx * (w / 2 + 0.003), y - dp / 2 + 0.01, z), "#aab0b2", "metal", bevel=0.002, seg=1)
        k.torus(0.034, 0.003, (x + sx * 0.0, y + dp / 2 + 0.03, z + sx * h * 0.3), "#8c9296", "metal", (0, 0, 0), 20, 5)
        k.cyl(0.011, 0.028, (x + sx * 0.05, y, z - h / 2 - 0.012), "#23272c", "plastic", sides=10)


def soil_station():
    k = Kit("sensor_soil")
    k.cyl(0.11, 0.05, (0, 0, 0.02), "#b1aca2", "concrete", sides=24, bevel=0.008)
    k.cyl(0.024, 1.75, (0, 0, 0.875), "#c4cacd", "metal", sides=20, bevel=0.003)
    enclosure(k, 0, -0.095, 1.12)
    mini_panel(k, (0, -0.06, 1.62), 35)
    k.cyl(0.008, 0.18, (0.09, -0.095, 1.36), "#17191c", "plastic", sides=10, bevel=0.003)
    # Two moisture probes in the soil on either side, with cables lying on the ground.
    for s, reach in ((-1, 0.46), (1, 0.55)):
        px = s * reach
        k.tube([(s * 0.05, -0.095, 0.95), (s * 0.05, -0.05, 0.6), (s * 0.05, -0.04, 0.12), (s * 0.16, -0.07, 0.02),
                (px * 0.75, -0.12, 0.016), (px, -0.1, 0.1), (px, -0.1, 0.13)], 0.0045, "#17191c", "rubber", 6, 6)
        k.cyl(0.021, 0.12, (px, -0.1, 0.075), "#2c6e49", "plastic", sides=16, bevel=0.006)
        k.cyl(0.023, 0.02, (px, -0.1, 0.02), "#23272c", "plastic", sides=16, bevel=0.003)
        k.box((0.05, 0.006, 0.09), (px, -0.1, -0.03), "#2f7a4f", "plastic", bevel=0.001, seg=1)
    k.box((0.10, 0.004, 0.07), (0, -0.026, 0.72), "#e9b93a", "paint", bevel=0.001, seg=1)
    return k.build(ao=0.8, ao_distance=0.25)


def light_station():
    k = Kit("sensor_light")
    k.cyl(0.11, 0.05, (0, 0, 0.02), "#b1aca2", "concrete", sides=24, bevel=0.008)
    k.cyl(0.024, 2.2, (0, 0, 1.1), "#c4cacd", "metal", sides=20, bevel=0.003)
    enclosure(k, 0, -0.095, 1.25, logo="#d08a1c")
    mini_panel(k, (0, -0.06, 1.72), 35)
    # Boom with a levelling plate and two light domes: one looks up, one looks at the crop.
    k.rod((-0.12, 0, 2.08), (0.72, 0, 2.08), 0.014, "#c4cacd", "metal", sides=14)
    k.rod((0, 0, 1.8), (0.32, 0, 2.07), 0.008, "#c4cacd", "metal", sides=10)
    k.box((0.07, 0.07, 0.06), (0, 0, 2.08), "#8c9296", "metal", bevel=0.006)
    for x, flip in ((0.68, 1), (0.44, -1)):
        k.cyl(0.05, 0.012, (x, 0, 2.08 + flip * 0.025), "#aab0b2", "metal", sides=28, bevel=0.003)
        k.cyl(0.034, 0.045, (x, 0, 2.08 + flip * 0.055), "#23272c", "plastic", sides=28, bevel=0.005)
        k.ball(0.022, (x, 0, 2.08 + flip * 0.075), "#f8f8f4", "plastic", sub=3)
        for i in range(3):
            a = i / 3 * 6.283
            k.cyl(0.004, 0.024, (x + math.cos(a) * 0.04, math.sin(a) * 0.04, 2.08 + flip * 0.03), "#c9a14a", "metal", sides=8)
        k.tube([(x, 0.034, 2.08 + flip * 0.05), (x - 0.03, 0.05, 2.04), (x - 0.15, 0.02, 2.06), (0.1, 0.022, 2.06), (0.03, 0.028, 1.9),
                (0.03, 0.02, 1.45)], 0.0035, "#17191c", "rubber", 5, 4)
    return k.build(ao=0.8, ao_distance=0.25)


def weather_station():
    k = Kit("sensor_weather")
    h = 4.6
    # Tripod mast on three footings.
    for i in range(3):
        a = i / 3 * 6.283 + 0.52
        fx, fy = math.cos(a) * 0.85, math.sin(a) * 0.85
        k.rod((fx, fy, 0.05), (0, 0, 1.55), 0.02, "#c4cacd", "metal", sides=14)
        k.rod((fx * 0.55, fy * 0.55, 0.62), (0, 0, 0.62), 0.01, "#c4cacd", "metal", sides=10)
        k.box((0.2, 0.2, 0.1), (fx, fy, 0.03), "#b1aca2", "concrete", (0, 0, math.degrees(a)), bevel=0.01)
        k.cyl(0.05, 0.012, (fx, fy, 0.09), "#8c9296", "metal", sides=20, bevel=0.002)
    k.cyl(0.032, h - 0.45, (0, 0, 0.45 + (h - 0.45) / 2), "#d0d5d7", "metal", sides=24, bevel=0.004)
    k.torus(0.045, 0.014, (0, 0, 1.55), "#8c9296", "metal", (0, 0, 0), 24, 8)
    enclosure(k, 0, -0.12, 1.75, 0.34, 0.44, 0.17, "#2a5f8f")
    mini_panel(k, (0, -0.1, 2.5), 38, 0.62, 0.44)

    # Cross arm: cup anemometer east, wind vane west.
    top = h - 0.25
    k.rod((-0.78, 0, top), (0.78, 0, top), 0.016, "#d0d5d7", "metal", sides=14)
    k.box((0.08, 0.08, 0.08), (0, 0, top), "#8c9296", "metal", bevel=0.008)
    k.cyl(0.022, 0.16, (0.74, 0, top + 0.09), "#23272c", "plastic", sides=20, bevel=0.004)
    k.cyl(0.03, 0.05, (0.74, 0, top + 0.19), "#3a4046", "plastic", r2=0.014, sides=20, bevel=0.003)
    for i in range(3):
        a = i / 3 * 6.283 + 0.4
        cx, cy = 0.74 + math.cos(a) * 0.15, math.sin(a) * 0.15
        k.rod((0.74, 0, top + 0.19), (cx, cy, top + 0.19), 0.0045, "#8c9296", "metal", sides=8)
        # Open cup: outer and inner half shells.
        for r, col in ((0.046, "#23272c"), (0.042, "#101214")):
            verts, faces = [], []
            for u in range(7):
                for v in range(13):
                    t, p = u / 6 * math.pi / 2, v / 12 * 2 * math.pi
                    out = (math.sin(t) * math.cos(p) * r, -math.cos(t) * r, math.sin(t) * math.sin(p) * r)
                    c, s = math.cos(a), math.sin(a)
                    verts.append((cx + out[0] * c - out[1] * s, cy + out[0] * s + out[1] * c, top + 0.19 + out[2]))
            for u in range(6):
                for v in range(12):
                    f = [u * 13 + v, u * 13 + v + 1, (u + 1) * 13 + v + 1, (u + 1) * 13 + v]
                    faces.append(f if r > 0.044 else f[::-1])
            k.add(verts, faces, "plastic", col)
    k.cyl(0.022, 0.16, (-0.74, 0, top + 0.09), "#23272c", "plastic", sides=20, bevel=0.004)
    k.rod((-0.74 - 0.2, -0.1, top + 0.2), (-0.74 + 0.24, 0.12, top + 0.2), 0.006, "#23272c", "plastic", sides=10)
    k.box((0.2, 0.005, 0.12), (-0.74 + 0.24, 0.12, top + 0.2), "#d0432c", "paint", (0, 0, 26.6), bevel=0.001, seg=1)
    k.ball(0.022, (-0.94, -0.1, top + 0.2), "#23272c", "plastic", (1.6, 1, 1), 2)

    # Radiation shield: stacked white plates around the thermometer.
    k.rod((0, 0, 3.25), (-0.42, 0, 3.25), 0.012, "#d0d5d7", "metal", sides=12)
    for i in range(10):
        k.cyl(0.10, 0.012, (-0.42, 0, 3.0 + i * 0.03), "#fbfbf8", "plastic", r2=0.075, sides=32, bevel=0.002, seg=1)
    k.cyl(0.08, 0.03, (-0.42, 0, 3.315), "#fbfbf8", "plastic", r2=0.05, sides=32, bevel=0.006)
    k.cyl(0.03, 0.3, (-0.42, 0, 3.12), "#4a5055", "plastic", sides=16)

    # Rain gauge on the other side.
    k.rod((0, 0, 2.95), (0.42, 0, 2.95), 0.012, "#d0d5d7", "metal", sides=12)
    k.cyl(0.10, 0.27, (0.42, 0, 3.08), "#f3f4f1", "plastic", sides=36, bevel=0.004)
    k.cyl(0.098, 0.02, (0.42, 0, 3.225), "#2b2f33", "plastic", r2=0.04, sides=36)
    k.torus(0.10, 0.006, (0.42, 0, 3.218), "#c9a14a", "metal", (0, 0, 0), 40, 8)
    k.tube([(0.05, -0.12, 1.5), (0.05, -0.1, 1.42), (0.036, -0.03, 1.6), (0.036, -0.02, 2.4), (0.036, -0.02, 3.4), (0.036, -0.01, top - 0.06),
            (0.3, 0, top - 0.03), (0.7, 0, top - 0.02)], 0.006, "#17191c", "rubber", 6, 5)
    # Lightning rod and guy wires.
    k.rod((0, 0, h), (0, 0, h + 0.5), 0.006, "#c9a14a", "metal", 0.0015, sides=10)
    return k.build(ao=0.8, ao_distance=0.3)


def drip():
    """One metre of drip line lying on the bed, with an emitter and a wet patch of soil under it."""
    k = Kit("drip")
    k.cyl(0.009, 1.004, (0, 0, 0.008), "#1c1f22", "rubber", (90, 0, 0), sides=8)
    k.cyl(0.0125, 0.05, (0, 0.2, 0.009), "#3a4046", "plastic", (90, 0, 0), sides=8)
    k.box((0.006, 0.03, 0.006), (0, 0.2, 0.021), "#2f6ea3", "plastic", bevel=0)
    return k.build(ao=0)


def header_pipe():
    """Two metres of the water pipe that feeds the drip lines, with a tee and a valve."""
    k = Kit("header")
    k.cyl(0.032, 2.004, (0, 0, 0.05), "#22262a", "rubber", (0, 90, 0), sides=16)
    for x in (-0.7, 0.7):
        k.cyl(0.04, 0.06, (x, 0, 0.05), "#2f6ea3", "plastic", (0, 90, 0), sides=16, bevel=0.004, seg=1)
        k.rod((x, 0, 0.05), (x, -0.12, 0.05), 0.012, "#2f6ea3", "plastic", sides=10)
        k.box((0.05, 0.014, 0.012), (x, -0.08, 0.075), "#c8362b", "plastic", bevel=0.003, seg=1)
    return k.build(ao=0.6, ao_distance=0.15)


def build_all():
    out = [bay(d) for d in range(3)]
    out += [tube_end(), drive(), soil_station(), light_station(), weather_station(), drip(), header_pipe()]
    for d in range(2):
        out += [post(0, d), post_shaft(d), post_foot(d)]
    return out
