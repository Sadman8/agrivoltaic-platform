"""Farmyard: inverter cabin, transformer, water tank with pump, tractor, crates, fence and gate."""

import math
import random

from kit import Kit

ZINC = "#a9b0b4"
DARK = "#23272c"


def bolts(k, points, r=0.012, axis=(90, 0, 0), color="#777d81"):
    for p in points:
        k.cyl(r, 0.012, p, color, "metal", axis, sides=6)


def cabin():
    """Inverter building, 9 x 5 m. The door side faces -Y (south)."""
    k = Kit("cabin")
    L, W, H = 9.0, 5.0, 3.0
    wall, trim = "#e4dfd2", "#4d5a62"
    k.box((L + 0.5, W + 0.5, 0.24), (0, 0, 0.06), "#aaa59a", "concrete", bevel=0.02)
    # Ribbed wall panels on all four sides.
    pitch = 0.3
    for side in (-1, 1):
        n = round(L / pitch)
        for i in range(n):
            x = -L / 2 + (i + 0.5) * pitch
            k.box((pitch - 0.012, 0.06, H - 0.2), (x, side * W / 2, 0.18 + (H - 0.2) / 2), wall, "paint", bevel=0.01, seg=1)
        n = round((W - 0.1) / pitch)
        for i in range(n):
            y = -W / 2 + 0.1 + (i + 0.5) * (W - 0.2) / n
            k.box((0.06, (W - 0.2) / n - 0.012, H - 0.2), (side * L / 2, y, 0.18 + (H - 0.2) / 2), wall, "paint", bevel=0.01, seg=1)
    k.box((L - 0.05, W - 0.05, H - 0.1), (0, 0, 0.2 + (H - 0.1) / 2), "#b9b4a7", "paint", bevel=0)
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.box((0.13, 0.13, H - 0.15), (sx * L / 2, sy * W / 2, 0.18 + (H - 0.15) / 2), trim, "paint", bevel=0.012)
    k.box((L + 0.06, 0.09, 0.14), (0, -W / 2, 0.25), trim, "paint", bevel=0.01)
    k.box((L + 0.06, 0.09, 0.14), (0, W / 2, 0.25), trim, "paint", bevel=0.01)

    # Low gable roof with standing seams, gutters and downpipes.
    pitch_deg = 9
    slope = (W / 2 + 0.45) / math.cos(math.radians(pitch_deg))
    ridge = H + 0.08 + math.tan(math.radians(pitch_deg)) * (W / 2 + 0.45)
    for s in (-1, 1):
        cy, cz = s * (W / 2 + 0.45) / 2, (H + 0.08 + ridge) / 2
        k.box((L + 0.9, slope, 0.06), (0, cy, cz), "#5b6870", "paint", (-s * pitch_deg, 0, 0), bevel=0.008)
        for i in range(21):
            x = -(L + 0.8) / 2 + i * (L + 0.8) / 20
            k.box((0.03, slope, 0.045), (x, cy, cz + 0.05), "#65737b", "paint", (-s * pitch_deg, 0, 0), bevel=0.006, seg=1)
        gy = s * (W / 2 + 0.5)
        k.rod((-L / 2 - 0.45, gy, H + 0.05), (L / 2 + 0.45, gy, H + 0.05), 0.06, "#7d888e", "metal", sides=16)
        k.tube([(L / 2 + 0.2, gy, H), (L / 2 + 0.2, s * (W / 2 + 0.2), H - 0.25), (L / 2 + 0.12, s * (W / 2 + 0.1), H - 0.6),
                (L / 2 + 0.12, s * (W / 2 + 0.1), 0.35), (L / 2 + 0.12, s * (W / 2 + 0.3), 0.2)], 0.04, "#7d888e", "metal", 12, 5)
    k.box((L + 0.95, 0.3, 0.05), (0, 0, ridge + 0.035), "#4d5a62", "paint", bevel=0.015)
    for s in (-1, 1):
        verts = [(s * L / 2, -W / 2, H + 0.05), (s * L / 2, W / 2, H + 0.05), (s * L / 2, 0, ridge - 0.05)]
        k.add(verts, [[0, 1, 2] if s > 0 else [2, 1, 0]], "paint", wall, smooth=False)

    y = -W / 2 - 0.035
    # Steel double door with frame, handle, hinges and a warning sign.
    k.box((2.0, 0.06, 2.35), (-2.4, y, 1.35), trim, "paint", bevel=0.008)
    for s in (-1, 1):
        k.box((0.9, 0.05, 2.2), (-2.4 + s * 0.46, y - 0.03, 1.32), "#3d5f86", "paint", bevel=0.012)
        for j in range(5):
            k.box((0.6, 0.012, 0.03), (-2.4 + s * 0.46, y - 0.06, 0.55 + j * 0.055), "#2f4b6b", "paint", (28, 0, 0), bevel=0)
        for z in (0.6, 1.35, 2.1):
            k.cyl(0.018, 0.11, (-2.4 + s * 0.925, y - 0.06, z), ZINC, "metal", sides=10, bevel=0.002, seg=1)
    k.box((0.03, 0.03, 0.16), (-2.44 + 0.13, y - 0.085, 1.3), "#d9dcdd", "metal", bevel=0.008)
    k.box((0.05, 0.015, 0.24), (-2.44 + 0.13, y - 0.06, 1.3), "#aab0b2", "metal", bevel=0.004)
    warn = [(-2.86 + dx, y - 0.059, 1.72 + dz) for dx, dz in ((-0.16, 0), (0.16, 0), (0, 0.28))]
    k.add(warn, [[0, 1, 2]], "paint", "#f2c31b", smooth=False)
    k.box((0.022, 0.004, 0.1), (-2.86, y - 0.061, 1.82), "#17191c", "paint", bevel=0)
    k.box((1.9, 0.75, 0.16), (-2.4, y - 0.42, 0.06), "#9b968b", "concrete", bevel=0.015)

    # Two wide air louvres and a window.
    for cx in (0.3, 2.0):
        k.box((1.35, 0.07, 1.0), (cx, y, 1.5), trim, "paint", bevel=0.008)
        for j in range(12):
            k.box((1.25, 0.05, 0.02), (cx, y - 0.04, 1.07 + j * 0.077), "#98a2a7", "metal", (-32, 0, 0), bevel=0.003, seg=1)
    k.box((0.95, 0.07, 0.8), (3.65, y, 1.75), trim, "paint", bevel=0.008)
    k.box((0.83, 0.02, 0.68), (3.65, y - 0.035, 1.75), "#33424c", "glass", bevel=0)
    k.box((0.03, 0.04, 0.68), (3.65, y - 0.04, 1.75), trim, "paint", bevel=0.004)

    # Lamp over the door, camera, cable trays and conduits.
    k.box((0.34, 0.12, 0.07), (-2.4, y - 0.09, 2.72), DARK, "plastic", bevel=0.015)
    k.box((0.28, 0.09, 0.012), (-2.4, y - 0.09, 2.68), "#fff2cf", "lampWarm", bevel=0)
    k.rod((-4.2, y, 2.6), (-4.2, y - 0.25, 2.6), 0.018, "#d9dcdd", "metal", sides=10)
    k.cyl(0.045, 0.2, (-4.2, y - 0.32, 2.55), "#eef0f0", "plastic", (70, 0, 20), sides=20, bevel=0.008)
    for i in range(5):
        z0 = 0.15
        k.tube([(L / 2 + 0.05, -1.6 + i * 0.09, 1.9), (L / 2 + 0.1, -1.6 + i * 0.09, 1.6), (L / 2 + 0.1, -1.6 + i * 0.09, z0),
                (L / 2 + 0.4, -1.6 + i * 0.09, -0.05)], 0.022, "#2b3035", "rubber", 10, 4)
    k.box((0.2, 0.7, 0.9), (L / 2 + 0.12, -1.42, 2.15), "#cfd4d6", "metal", bevel=0.012)

    # Split air conditioner with fan grille on the north wall.
    by = W / 2 + 0.28
    k.box((0.95, 0.38, 0.72), (1.6, by, 0.98), "#e9ebea", "plastic", bevel=0.02, seg=3)
    k.cyl(0.27, 0.02, (1.48, by + 0.19, 0.98), DARK, "plastic", (90, 0, 0), sides=36)
    for r in (0.08, 0.15, 0.22, 0.28):
        k.torus(r, 0.004, (1.48, by + 0.205, 0.98), "#c9cdce", "metal", (90, 0, 0), 32, 5)
    for x in (1.25, 1.95):
        k.box((0.05, 0.4, 0.05), (x, by - 0.02, 0.6), ZINC, "metal", bevel=0.004)
    # Roof vent and antenna.
    k.cyl(0.14, 0.35, (2.8, 0.9, ridge - 0.02), ZINC, "metal", sides=24, bevel=0.008)
    k.ball(0.2, (2.8, 0.9, ridge + 0.26), "#b9c0c3", "metal", (1, 1, 0.8), 3)
    k.rod((-3.8, 0.4, ridge - 0.1), (-3.8, 0.4, ridge + 1.5), 0.016, "#c4cacd", "metal", sides=10)
    for j in range(4):
        k.rod((-3.8 - 0.24 + j * 0.03, 0.4, ridge + 1.0 + j * 0.13), (-3.8 + 0.24 - j * 0.03, 0.4, ridge + 1.0 + j * 0.13), 0.007, "#c4cacd", "metal", sides=8)
    return k.build(ao=0.4, ao_distance=0.8)


def transformer():
    """Step-up transformer with radiators and bushings, on a pad inside a bund."""
    k = Kit("transformer")
    k.box((3.2, 2.6, 0.24), (0, 0, 0.06), "#aaa59a", "concrete", bevel=0.02)
    green = "#5f7a68"
    k.box((1.5, 1.0, 1.35), (0, 0, 0.98), green, "paint", bevel=0.02)
    k.box((1.66, 1.16, 0.07), (0, 0, 1.68), green, "paint", bevel=0.012)
    k.box((1.7, 0.14, 0.12), (0, -0.4, 0.24), "#4a5f51", "paint", bevel=0.01)
    k.box((1.7, 0.14, 0.12), (0, 0.4, 0.24), "#4a5f51", "paint", bevel=0.01)
    for s in (-1, 1):
        for i in range(13):
            k.box((0.022, 0.3, 1.05), (-0.62 + i * 0.103, s * 0.67, 1.0), "#67836f", "paint", bevel=0.008, seg=1)
        k.rod((-0.68, s * 0.7, 1.5), (0.68, s * 0.7, 1.5), 0.035, green, "paint", sides=14)
        k.rod((-0.68, s * 0.7, 0.5), (0.68, s * 0.7, 0.5), 0.035, green, "paint", sides=14)
    k.cyl(0.19, 1.15, (0.1, 0.3, 2.12), green, "paint", (0, 90, 0), sides=32, bevel=0.02)
    for x in (-0.3, 0.5):
        k.rod((x, 0.3, 1.7), (x, 0.3, 2.0), 0.03, green, "paint", sides=10)
    for i in range(3):
        x = -0.42 + i * 0.36
        for j in range(5):
            k.cyl(0.075 - j * 0.006, 0.03, (x, -0.25, 1.75 + j * 0.055), "#6b3a2a", "ceramic", r2=0.045 - j * 0.004, sides=24, bevel=0.003, seg=1)
        k.cyl(0.014, 0.42, (x, -0.25, 1.92), "#c08a4a", "metal", sides=12)
        k.tube([(x, -0.25, 2.12), (x, -0.32, 2.2), (x - 0.05, -0.75, 1.9), (x - 0.05, -1.0, 1.1), (x - 0.05, -1.05, 0.05)], 0.022, DARK, "rubber", 10, 6)
    k.box((0.42, 0.13, 0.55), (0.83, 0, 1.1), "#cfd4d6", "metal", (0, 0, 90), bevel=0.012)
    k.cyl(0.05, 0.03, (0.905, -0.1, 1.22), "#f3f4f1", "plastic", (0, 90, 0), sides=20, bevel=0.004)
    bolts(k, [(x, y, 1.72) for x in (-0.78, -0.4, 0, 0.4, 0.78) for y in (-0.54, 0.54)], 0.018, (0, 0, 0))
    # Low fence round the pad.
    for x in (-1.5, 0, 1.5):
        for y in (-1.2, 1.2):
            k.rod((x, y, 0.18), (x, y, 1.15), 0.022, "#f0c22e", "paint", sides=12)
    for y in (-1.2, 1.2):
        for z in (0.62, 1.13):
            k.rod((-1.5, y, z), (1.5, y, z), 0.018, "#f0c22e", "paint", sides=12)
    for z in (0.62, 1.13):
        k.rod((-1.5, -1.2, z), (-1.5, 1.2, z), 0.018, "#f0c22e", "paint", sides=12)
    return k.build(ao=0.95, ao_distance=0.5)


def tank():
    """Corrugated water tank, 6 m across, with a ladder, a level gauge and a pump set."""
    k = Kit("tank")
    R, H, sides = 3.0, 4.2, 72
    k.cyl(R + 0.35, 0.25, (0, 0, 0.04), "#aaa59a", "concrete", sides=64, bevel=0.02)
    rings = 84
    verts, faces = [], []
    for j in range(rings + 1):
        z = 0.16 + j / rings * H
        # 21 ribs, each drawn with four rings.
        r = R + 0.03 * math.sin((j / 4 + 0.125) * 2 * math.pi)
        for i in range(sides):
            a = i / sides * 2 * math.pi
            verts.append((math.cos(a) * r, math.sin(a) * r, z))
    for j in range(rings):
        for i in range(sides):
            i2 = (i + 1) % sides
            faces.append([j * sides + i, j * sides + i2, (j + 1) * sides + i2, (j + 1) * sides + i])
    k.add(verts, faces, "metal", "#8fa8a4")
    for z in (0.2, 1.24, 2.29, 3.34, 4.33):
        k.torus(R + 0.02, 0.035, (0, 0, z), "#7b918e", "metal", (0, 0, 0), 72, 8)
    for i in range(12):
        a = i / 12 * 2 * math.pi
        k.box((0.05, 0.09, H), (math.cos(a) * (R + 0.04), math.sin(a) * (R + 0.04), 0.16 + H / 2), "#7b918e", "metal",
              (0, 0, math.degrees(a)), bevel=0.006, seg=1)
    # Conical roof in ribbed segments, with hatch and vent.
    k.cyl(R + 0.12, 0.75, (0, 0, 0.16 + H + 0.39), "#6f8683", "metal", r2=0.28, sides=48, bevel=0.01)
    for i in range(24):
        a = i / 24 * 2 * math.pi
        k.rod((math.cos(a) * (R + 0.1), math.sin(a) * (R + 0.1), 0.2 + H), (math.cos(a) * 0.28, math.sin(a) * 0.28, 0.955 + H),
              0.018, "#7f9693", "metal", sides=6)
    k.cyl(0.3, 0.16, (0, 0, H + 1.0), "#5e7370", "metal", sides=32, bevel=0.02)
    k.cyl(0.42, 0.03, (0, 0, H + 1.12), "#5e7370", "metal", r2=0.1, sides=32)
    k.box((0.75, 0.75, 0.1), (1.7, 0, H + 0.52), "#5e7370", "metal", (0, 15.5, 0), bevel=0.02)

    # Caged ladder on the south side.
    y = -R - 0.2
    for x in (-0.23, 0.23):
        k.rod((x, y, 0.1), (x, y, H + 1.1), 0.022, "#f0c22e", "paint", sides=12)
        for z in (0.6, 2.2, 3.9):
            k.rod((x, y, z), (x, -R, z), 0.016, "#f0c22e", "paint", sides=8)
    for j in range(17):
        k.rod((-0.23, y, 0.35 + j * 0.28), (0.23, y, 0.35 + j * 0.28), 0.014, "#f0c22e", "paint", sides=10)
    for j in range(5):
        k.torus(0.36, 0.012, (0, y - 0.12, 2.3 + j * 0.65), "#f0c22e", "paint", (0, 0, 180), 24, 6, 180)
    for a in (200, 235, 270, 305, 340):
        r = math.radians(a)
        k.rod((math.cos(r) * 0.36, y - 0.12 + math.sin(r) * 0.36, 2.3), (math.cos(r) * 0.36, y - 0.12 + math.sin(r) * 0.36, 4.9), 0.01, "#f0c22e", "paint", sides=6)

    # Level gauge, outlet, valve, pump and filters on the west side.
    k.box((0.02, 0.16, 3.4), (-R - 0.075, 0.9, 2.2), "#f6f7f4", "plastic", bevel=0.004)
    for j in range(18):
        k.box((0.004, 0.1 if j % 3 else 0.15, 0.012), (-R - 0.088, 0.9, 0.6 + j * 0.19), "#23272c", "plastic", bevel=0)
    k.box((0.02, 0.05, 0.09), (-R - 0.1, 0.9, 2.9), "#d0432c", "paint", bevel=0.004)
    k.box((1.9, 2.3, 0.16), (-R - 1.35, -0.2, 0.04), "#aaa59a", "concrete", bevel=0.02)
    pipe = "#2f6ea3"
    k.tube([(-R + 0.05, -0.2, 0.55), (-R - 0.5, -0.2, 0.55), (-R - 0.75, -0.2, 0.55)], 0.075, pipe, "paint", 20, 3)
    k.cyl(0.13, 0.03, (-R - 0.12, -0.2, 0.55), pipe, "paint", (0, 90, 0), sides=24, bevel=0.004)
    k.cyl(0.1, 0.2, (-R - 0.45, -0.2, 0.55), "#3a4046", "metal", (0, 90, 0), sides=24, bevel=0.02)
    k.rod((-R - 0.45, -0.2, 0.6), (-R - 0.45, -0.2, 0.88), 0.014, "#c4cacd", "metal", sides=10)
    k.torus(0.13, 0.014, (-R - 0.45, -0.2, 0.88), "#c8362b", "paint", (0, 0, 0), 28, 8)
    for a in (0, 60, 120):
        k.rod((-R - 0.45 - 0.13 * math.cos(math.radians(a)), -0.2 - 0.13 * math.sin(math.radians(a)), 0.88),
              (-R - 0.45 + 0.13 * math.cos(math.radians(a)), -0.2 + 0.13 * math.sin(math.radians(a)), 0.88), 0.008, "#c8362b", "paint", sides=6)
    px = -R - 1.05
    k.cyl(0.21, 0.2, (px, -0.2, 0.5), pipe, "paint", (0, 90, 0), sides=32, bevel=0.03, seg=3)
    k.cyl(0.17, 0.55, (px - 0.42, -0.2, 0.5), "#2a5f8f", "paint", (0, 90, 0), sides=32, bevel=0.02)
    for i in range(16):
        a = i / 16 * 2 * math.pi
        k.box((0.42, 0.012, 0.03), (px - 0.42, -0.2 + math.cos(a) * 0.18, 0.5 + math.sin(a) * 0.18), "#2a5f8f", "paint", (90 - math.degrees(a), 0, 0), bevel=0)
    k.cyl(0.15, 0.07, (px - 0.73, -0.2, 0.5), DARK, "plastic", (0, 90, 0), sides=28, bevel=0.015)
    k.box((1.05, 0.42, 0.09), (px - 0.32, -0.2, 0.2), "#4d5a62", "paint", bevel=0.01)
    k.tube([(px, -0.2, 0.7), (px, -0.2, 1.05), (px, -0.05, 1.2), (px, 0.45, 1.2)], 0.055, pipe, "paint", 18, 5)
    for i in range(2):
        fy = 0.45 + i * 0.42
        k.cyl(0.13, 0.7, (px, fy, 0.82), "#3a4046", "plastic", sides=28, bevel=0.03, seg=3)
        k.cyl(0.15, 0.06, (px, fy, 1.12), "#c8362b", "plastic", sides=28, bevel=0.012)
        k.cyl(0.035, 0.07, (px, fy, 1.24), "#f3f4f1", "plastic", (90, 0, 0), sides=20, bevel=0.004)
    k.tube([(px, 0.87, 0.55), (px, 1.15, 0.5), (px, 1.35, 0.3), (px, 1.5, -0.1)], 0.055, pipe, "paint", 18, 5)
    return k.build(ao=0.95, ao_distance=0.7)


def wheel(k, x, y, r, width, rim_r, lugs):
    """Tractor wheel turning around X, with chevron lugs and a dished rim."""
    side = 1 if x > 0 else -1
    profile = [(rim_r, -0.5), (rim_r + (r - rim_r) * 0.45, -0.53), (r * 0.94, -0.5), (r * 0.97, -0.36), (r * 0.975, 0),
               (r * 0.97, 0.36), (r * 0.94, 0.5), (rim_r + (r - rim_r) * 0.45, 0.53), (rim_r, 0.5)]
    n = 56
    verts, faces = [], []
    for i in range(n):
        a = i / n * 2 * math.pi
        for pr, pw in profile:
            verts.append((x + pw * width, y + math.cos(a) * pr, r + math.sin(a) * pr))
    m = len(profile)
    for i in range(n):
        i2 = (i + 1) % n
        for j in range(m - 1):
            faces.append([i * m + j, i2 * m + j, i2 * m + j + 1, i * m + j + 1])
    k.add(verts, faces, "rubber", "#24262a")
    for i in range(lugs):
        for s in (-1, 1):
            a = (i + (0.25 if s > 0 else 0.75)) / lugs * 2 * math.pi
            rr = r * 0.985
            k.box((width * 0.56, 0.05 * r / 0.8, r * 0.075), (x + s * width * 0.24, y + math.cos(a) * rr, r + math.sin(a) * rr),
                  "#2a2d31", "rubber", (math.degrees(a) + 90, 0, 0), bevel=0.006, seg=1)
    yellow = "#e8b51f"
    k.torus(rim_r, 0.022, (x + side * width * 0.47, y, r), yellow, "paint", (0, 90, 0), 48, 8)
    k.cyl(rim_r * 0.99, 0.02, (x + side * width * 0.2, y, r), yellow, "paint", (0, 90, 0), sides=48)
    k.cyl(rim_r, width * 0.9, (x, y, r), "#c79a18", "paint", (0, 90, 0), sides=48)
    k.cyl(rim_r * 0.42, 0.12, (x + side * width * 0.42, y, r), yellow, "paint", (0, 90, 0), sides=32, bevel=0.015)
    k.cyl(rim_r * 0.2, 0.1, (x + side * width * 0.54, y, r), "#3a4046", "metal", (0, 90, 0), sides=24, bevel=0.012)
    for i in range(8):
        a = i / 8 * 2 * math.pi
        k.cyl(0.018, 0.03, (x + side * (width * 0.42 + 0.065), y + math.cos(a) * rim_r * 0.32, r + math.sin(a) * rim_r * 0.32),
              "#8c9296", "metal", (0, 90, 0), sides=6)


def tractor():
    """Compact row-crop tractor, about 4 m long, nose towards -Y."""
    k = Kit("tractor")
    green, dark = "#2f7a35", "#25292d"
    for s in (-1, 1):
        wheel(k, s * 0.82, 0.95, 0.76, 0.42, 0.42, 20)
        wheel(k, s * 0.76, -1.25, 0.5, 0.30, 0.27, 18)
    # Chassis, axles and engine.
    k.box((0.34, 2.7, 0.3), (0, -0.25, 0.68), dark, "metal", bevel=0.03)
    k.cyl(0.13, 1.5, (0, 0.95, 0.76), dark, "metal", (0, 90, 0), sides=24, bevel=0.01)
    k.box((1.3, 0.16, 0.14), (0, -1.25, 0.52), dark, "metal", bevel=0.02)
    k.box((0.44, 1.1, 0.42), (0, -0.95, 0.92), "#3a4046", "metal", bevel=0.03)
    # Bonnet: tapered, rounded, with side grilles and a front grille.
    rings = [(-1.86, 0.50, 0.86, 1.26), (-1.78, 0.58, 0.82, 1.36), (-1.5, 0.62, 0.84, 1.43), (-1.0, 0.65, 0.86, 1.47), (-0.42, 0.68, 0.88, 1.51)]
    verts, faces = [], []
    m = 17
    for y, w, z0, z1 in rings:
        for i in range(m):
            t = i / (m - 1)
            a = math.pi * t
            cx = -math.cos(a)
            sx = math.copysign(abs(cx) ** 0.35, cx) * w / 2
            sz = z0 + (z1 - z0) * abs(math.sin(a)) ** 0.42
            verts.append((sx, y, sz))
    for j in range(len(rings) - 1):
        for i in range(m - 1):
            a = j * m + i
            faces.append([a, a + 1, a + m + 1, a + m][::-1])
    faces.append(list(range(m)))
    faces.append(list(range((len(rings) - 1) * m, len(rings) * m))[::-1])
    k.add(verts, faces, "paint", green)
    k.box((0.42, 0.03, 0.32), (0, -1.875, 1.05), "#17191c", "plastic", bevel=0.02)
    for j in range(7):
        k.box((0.38, 0.02, 0.012), (0, -1.895, 0.93 + j * 0.042), "#4a5055", "plastic", bevel=0.002, seg=1)
    for s in (-1, 1):
        k.cyl(0.062, 0.04, (s * 0.155, -1.885, 1.255), "#f7f5e8", "lampWarm", (90, 0, 0), sides=24, bevel=0.008)
        for j in range(6):
            k.box((0.012, 0.5, 0.02), (s * 0.328, -1.2, 1.0 + j * 0.05), "#1d2023", "plastic", bevel=0.003, seg=1)
        k.box((0.008, 1.1, 0.035), (s * 0.336, -1.05, 1.36), "#f3d21f", "paint", bevel=0.002, seg=1)
    # Front weights.
    for i in range(6):
        k.box((0.062, 0.16, 0.28), (-0.175 + i * 0.07, -2.0, 0.72), "#3a4046", "metal", bevel=0.014)
    # Exhaust with rain cap.
    k.cyl(0.042, 0.34, (0.36, -0.75, 1.55), "#3a4046", "metal", sides=20, bevel=0.006)
    k.cyl(0.027, 0.75, (0.36, -0.75, 1.95), "#c4cacd", "metal", sides=20)
    k.tube([(0.36, -0.75, 2.3), (0.36, -0.75, 2.38), (0.38, -0.7, 2.46), (0.42, -0.62, 2.5)], 0.027, "#c4cacd", "metal", 16, 4)

    # Mudguards following the rear wheels.
    for s in (-1, 1):
        verts, faces = [], []
        for i in range(17):
            a = math.radians(12 + i * 9.2)
            for x in (0.56, 1.06):
                for rr in (0.86, 0.885):
                    verts.append((s * x, 0.95 - math.cos(a) * rr, 0.76 + math.sin(a) * rr))
        for i in range(16):
            a = i * 4
            for q in ([a, a + 4, a + 6, a + 2], [a + 1, a + 3, a + 7, a + 5], [a, a + 1, a + 5, a + 4], [a + 2, a + 6, a + 7, a + 3]):
                faces.append(q if s > 0 else q[::-1])
        k.add(verts, faces, "paint", green)
        k.box((0.16, 0.03, 0.08), (s * 0.95, 1.79, 1.12), "#b3241c", "lampRed", bevel=0.008)
        # Steps and side tank.
        for j in range(3):
            k.box((0.26, 0.24, 0.025), (s * 0.62, -0.32, 0.42 + j * 0.24), dark, "metal", bevel=0.006)
        k.box((0.02, 0.26, 0.62), (s * 0.5, -0.32, 0.66), dark, "metal", bevel=0.004)

    # Cab: floor, pillars, glass, roof, seat, wheel and mirrors.
    k.box((1.16, 1.3, 0.09), (0, 0.42, 1.02), dark, "metal", bevel=0.015)
    posts = [((0.52, -0.22, 1.05), (0.47, -0.08, 2.32)), ((0.56, 0.42, 1.4), (0.52, 0.42, 2.34)), ((0.54, 1.06, 1.5), (0.48, 1.0, 2.32))]
    for s in (-1, 1):
        for a, b in posts:
            k.rod((s * a[0], a[1], a[2]), (s * b[0], b[1], b[2]), 0.028, dark, "paint", sides=12)
        g = [(s * 0.53, -0.2, 1.08), (s * 0.55, 0.42, 1.42), (s * 0.51, 0.42, 2.32), (s * 0.465, -0.08, 2.32)]
        k.add(g, [[0, 1, 2, 3] if s > 0 else [3, 2, 1, 0]], "glass", "#9fb4bb", smooth=False)
        g = [(s * 0.55, 0.42, 1.42), (s * 0.53, 1.06, 1.5), (s * 0.475, 1.0, 2.32), (s * 0.51, 0.42, 2.32)]
        k.add(g, [[0, 1, 2, 3] if s > 0 else [3, 2, 1, 0]], "glass", "#9fb4bb", smooth=False)
        k.rod((s * 0.5, -0.12, 2.0), (s * 0.86, -0.22, 2.02), 0.011, dark, "metal", sides=8)
        k.box((0.17, 0.035, 0.3), (s * 0.92, -0.22, 1.95), dark, "plastic", bevel=0.012)
        k.box((0.145, 0.006, 0.27), (s * 0.92, -0.201, 1.95), "#c9d6dc", "glass", bevel=0)
    k.add([(-0.52, -0.22, 1.5), (0.52, -0.22, 1.5), (0.465, -0.08, 2.32), (-0.465, -0.08, 2.32)], [[0, 1, 2, 3]], "glass", "#9fb4bb", smooth=False)
    k.add([(0.53, 1.06, 1.5), (-0.53, 1.06, 1.5), (-0.475, 1.0, 2.32), (0.475, 1.0, 2.32)], [[0, 1, 2, 3]], "glass", "#9fb4bb", smooth=False)
    k.box((1.02, 0.06, 0.48), (0, -0.24, 1.27), dark, "plastic", bevel=0.02)
    k.box((1.2, 1.4, 0.13), (0, 0.45, 2.4), green, "paint", bevel=0.045, seg=4)
    k.box((1.02, 1.22, 0.05), (0, 0.45, 2.475), "#e9ebea", "paint", bevel=0.02, seg=3)
    for s in (-1, 1):
        for y, face in ((-0.27, -1), (1.17, 1)):
            k.box((0.15, 0.05, 0.08), (s * 0.4, y, 2.4), "#f7f5e8", "lampWarm", bevel=0.01)
    k.cyl(0.05, 0.1, (-0.45, 0.95, 2.55), "#ef8a1d", "lampAmber", sides=20, bevel=0.012)
    k.box((0.48, 0.46, 0.12), (0, 0.62, 1.42), "#1d2023", "rubber", bevel=0.04, seg=3)
    k.box((0.46, 0.12, 0.56), (0, 0.86, 1.72), "#1d2023", "rubber", (-10, 0, 0), bevel=0.04, seg=3)
    k.rod((0, -0.1, 1.45), (0, 0.12, 1.68), 0.022, dark, "metal", sides=12)
    k.torus(0.18, 0.016, (0, 0.14, 1.7), "#17191c", "rubber", (40, 0, 0), 36, 8)
    for a in (90, 210, 330):
        r = math.radians(a)
        m4 = Kit.place((0, 0.14, 1.7), (40, 0, 0))
        from mathutils import Vector

        k.rod(m4 @ Vector((0, 0, 0)), m4 @ Vector((math.cos(r) * 0.18, math.sin(r) * 0.18, 0)), 0.009, "#17191c", "metal", sides=8)
    # Rear hitch, PTO guard and drawbar.
    for s in (-1, 1):
        k.rod((s * 0.3, 1.2, 0.5), (s * 0.36, 1.95, 0.42), 0.03, dark, "metal", sides=12)
        k.rod((s * 0.3, 1.25, 1.05), (s * 0.35, 1.7, 0.47), 0.016, "#c4cacd", "metal", sides=10)
    k.rod((0, 1.2, 1.0), (0, 1.85, 0.86), 0.024, dark, "metal", sides=12)
    k.box((0.1, 0.5, 0.04), (0, 1.55, 0.42), dark, "metal", bevel=0.008)
    k.box((0.3, 0.14, 0.24), (0, 1.32, 0.66), "#f0c22e", "paint", bevel=0.02)
    return k.build(ao=0.95, ao_distance=0.5)


def crates():
    """Pallets with stacked harvest crates."""
    k = Kit("crates")
    rnd = random.Random(4)

    def pallet(x, y, turn):
        m = Kit.place((x, y, 0), (0, 0, turn))
        for i in range(3):
            p = m @ __import__("mathutils").Vector((0, -0.44 + i * 0.44, 0.045))
            k.box((1.2, 0.1, 0.09), p, "#9c7b50", "wood", (0, 0, turn), bevel=0.006, seg=1)
        for i in range(9):
            p = m @ __import__("mathutils").Vector((-0.55 + i * 0.1375, 0, 0.102))
            k.box((0.1, 1.0, 0.022), p, "#b08d5e" if i % 2 else "#a68256", "wood", (0, 0, turn), bevel=0.004, seg=1)
        return m

    from mathutils import Vector

    def crate(m, x, y, z, turn, color):
        w, d, h, t = 0.56, 0.38, 0.27, 0.014
        for e in (-1, 1):
            for j in range(4):
                k.box((w, t, 0.045), m @ Vector((x, y + e * (d / 2 - t), z + 0.03 + j * 0.066)), color, "plastic", (0, 0, turn), bevel=0)
                k.box((t, d, 0.045), m @ Vector((x + e * (w / 2 - t), y, z + 0.03 + j * 0.066)), color, "plastic", (0, 0, turn), bevel=0)
            for f in (-1, 1):
                k.box((0.03, 0.03, h), m @ Vector((x + e * (w / 2 - 0.01), y + f * (d / 2 - 0.01), z + h / 2)), color, "plastic", (0, 0, turn), bevel=0.004, seg=1)
        k.box((w - 0.02, d - 0.02, 0.012), m @ Vector((x, y, z + 0.01)), color, "plastic", (0, 0, turn), bevel=0)

    m = pallet(0, 0, 8)
    for z in range(4):
        for x in (-0.29, 0.29):
            for y in (-0.21, 0.21):
                if z == 3 and x > 0:
                    continue
                crate(m, x, y, 0.115 + z * 0.275, 8 + rnd.uniform(-2, 2), "#2f7d5a" if (z + (x > 0)) % 2 else "#2a6f8f")
    m = pallet(1.7, 0.25, -14)
    for z in range(2):
        for x in (-0.29, 0.29):
            for y in (-0.21, 0.21):
                crate(m, x, y, 0.115 + z * 0.275, -14, "#2f7d5a")
    # Lettuces in the open crates on top.
    for x in (-0.29, 0.29):
        for y in (-0.21, 0.21):
            for i in range(6):
                p = m @ Vector((x - 0.18 + (i % 3) * 0.18, y - 0.09 + (i // 3) * 0.18, 0.115 + 0.275 + 0.24))
                k.ball(0.095, p, rnd.choice(["#8fbf4e", "#7fb044", "#9cc85a"]), "produce", (1, 1, 0.75), 2, 0.0,
                       lambda q: 0.10 * math.sin(q.x * 9 + q.z * 5) * math.cos(q.y * 8))
    for i in range(3):
        pallet(3.1, 0.1, 4 + i * 3)
    return k.build(ao=0.5, ao_distance=0.3)


def fence():
    """One 3 m bay of welded mesh fence. The mesh itself is a picture with holes."""
    k = Kit("fence")
    k.box((0.06, 0.04, 2.1), (0, 0, 1.05), "#4f6b58", "paint", bevel=0.004, seg=1)
    k.box((0.066, 0.046, 0.02), (0, 0, 2.105), "#23272c", "plastic", bevel=0.004, seg=1)
    k.cyl(0.13, 0.08, (0, 0, 0.01), "#b1aca2", "concrete", sides=16)
    k.panel(2.96, 1.9, (1.5, 0, 1.02), "#ffffff", "mesh", uv=0.25)
    for z in (0.3, 0.9, 1.5, 1.95):
        k.box((2.96, 0.02, 0.022), (1.5, 0, z), "#577561", "paint", bevel=0)
    for z in (0.3, 1.1, 1.9):
        k.box((0.08, 0.05, 0.04), (0, -0.01, z), "#3d5546", "metal", bevel=0.004, seg=1)
    return k.build(ao=0.4)


def gate():
    """Double field gate, 6 m wide."""
    k = Kit("gate")
    c = "#4f6b58"
    for s in (-1, 1):
        k.box((0.14, 0.14, 2.3), (s * 3.05, 0, 1.15), c, "paint", bevel=0.01)
        k.box((0.16, 0.16, 0.03), (s * 3.05, 0, 2.31), DARK, "plastic", bevel=0.006)
        k.cyl(0.24, 0.1, (s * 3.05, 0, 0.02), "#b1aca2", "concrete", sides=24, bevel=0.01)
        x0, x1 = s * 0.03, s * 2.92
        for z in (0.2, 1.1, 2.0):
            k.box((2.9, 0.045, 0.045), ((x0 + x1) / 2, 0, z), c, "paint", bevel=0.005, seg=1)
        for i in range(25):
            k.rod((x0 + (x1 - x0) * i / 24, 0, 0.2), (x0 + (x1 - x0) * i / 24, 0, 2.0), 0.011, c, "paint", sides=8)
        k.rod((x0, 0, 2.0), (x1, 0, 1.1), 0.014, c, "paint", sides=8)
        for z in (0.45, 1.75):
            k.cyl(0.026, 0.14, (s * 2.95, 0, z), ZINC, "metal", sides=14, bevel=0.003)
    k.box((0.13, 0.09, 0.2), (0, 0, 1.12), DARK, "metal", bevel=0.01)
    k.box((0.6, 0.012, 0.4), (1.5, -0.04, 1.45), "#f3f4f1", "paint", bevel=0.003)
    k.box((0.6, 0.014, 0.11), (1.5, -0.042, 1.595), "#c8362b", "paint", bevel=0.002, seg=1)
    for j in range(3):
        k.box((0.44 - j * 0.07, 0.004, 0.024), (1.5, -0.049, 1.46 - j * 0.06), "#3a4046", "paint", bevel=0)
    return k.build(ao=0.7, ao_distance=0.4)


def stones():
    """Three small field stones, scattered along the tracks."""
    out = []
    from mathutils import Vector, noise

    for i in range(3):
        k = Kit(f"stone_{i}")
        k.ball(0.1, (0, 0, 0.03), ["#a39a88", "#8f8878", "#b3a992"][i], "concrete", (1.2, 0.9, 0.62), 2, 0,
               lambda p: 0.32 * noise.noise(Vector(p) * 1.3 + Vector((i * 7.3, 0, 0))) + 0.08 * noise.noise(Vector(p) * 4))
        out.append(k.build(sharp=40, ao=0.7, ao_distance=0.1))
    return out


def build_all():
    return [cabin(), transformer(), tank(), tractor(), crates(), fence(), gate(), *stones()]
