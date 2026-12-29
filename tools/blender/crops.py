"""Crops of Bangladesh: rice, ginger, turmeric, onion, garlic, tomato and eggplant.

They follow the same rules as the crops in plants.py, but each one gets a file of its own, so the
web app only downloads the plants that a field really has.
"""

import math
import random

from mathutils import Vector

from kit import Kit, srgb
from plants import FULL, HERO, HIGH, LOW, MID, SEEDLING, YOUNG, flower, leaf

GROWN = [0.27, 0.66, 1.0]


def around(i, rnd, spread=0.25):
    """Leaves and stems turn by the golden angle, a little unevenly."""
    return i * 2.39996 + rnd.uniform(-spread, spread)


def quill(k, base, turn, length, r, lean, droop, sides, steps, color="#ffffff", tint=1.0):
    """A round hollow leaf that ends in a point, like an onion's."""
    verts, faces, cols = [], [], []
    x = h = 0.0
    dx, dy = math.cos(turn), math.sin(turn)
    shade = srgb(color) if tint == 0 else (1, 1, 1)
    for j in range(steps + 1):
        t = j / steps
        a = lean - droop * t
        if j:
            x += math.cos(a) * length / steps
            h += math.sin(a) * length / steps
        wide = r * (0.75 + 0.6 * math.sin(math.pi * min(1, t * 1.15)) - 0.62 * t) * (1 - t**5)
        for i in range(sides):
            b = i / sides * 2 * math.pi
            side, up = math.cos(b) * wide, math.sin(b) * wide
            verts.append((base[0] + dx * (x - math.sin(a) * up) - dy * side,
                          base[1] + dy * (x - math.sin(a) * up) + dx * side,
                          base[2] + h + math.cos(a) * up))
            tone = 0.72 + 0.32 * min(1, t * 1.4)
            cols.append(tuple(tone * c for c in shade))
    for j in range(steps):
        for i in range(sides):
            n = (i + 1) % sides
            faces.append([j * sides + i, j * sides + n, (j + 1) * sides + n, (j + 1) * sides + i])
    k.add(verts, faces, "leaf", cols, tint, [(0.02, 0.02)] * len(verts))


def rice(k, d, rnd, stage):
    grown = [0.3, 0.7, 1.0][stage]
    n = [[7, 6, 5, 4], [18, 13, 9, 5], [30, 20, 11, 6]][stage][d]
    for i in range(n):
        inner = i / n
        turn = around(i, rnd)
        foot = 0.045 * grown * (1 - inner)
        at = (math.cos(turn) * foot, math.sin(turn) * foot, 0)
        leaf(k, at, turn, (0.66 - 0.12 * inner) * grown * rnd.uniform(0.88, 1.1),
             (0.019 if d < 2 else 0.036 if d == 2 else 0.075) * (0.6 + 0.4 * grown),
             1.22 + inner * 0.27, 1.05 - inner * 0.55, [HIGH, MID, LOW, LOW][d], widest=0.42, fold=0.35,
             base=0.62, tip=1.06)
    if stage != FULL:
        return
    # Heads heavy with grain hang over at the top.
    for i in range([8, 6, 4, 2][d]):
        turn = around(i, rnd, 0.4) + 0.8
        dx, dy = math.cos(turn), math.sin(turn)
        tall = rnd.uniform(0.6, 0.7)
        path = [(dx * 0.02, dy * 0.02, 0.05), (dx * 0.07, dy * 0.07, tall * 0.7),
                (dx * 0.115, dy * 0.115, tall), (dx * 0.185, dy * 0.185, tall - 0.012),
                (dx * 0.235, dy * 0.235, tall - 0.085)]
        if d < 2:
            k.tube(path, 0.0022, "#c3ba62", "leaf", 3, 3 if d == 0 else 1)
        grains = [20, 5, 1, 1][d]
        for g in range(grains):
            t = g / max(1, grains - 1)
            a, b = (path[2], path[3]) if t < 0.5 else (path[3], path[4])
            u = (t * 2) % 1 if t < 1 else 1
            c = Vector(a).lerp(Vector(b), u)
            off = 0.009 if d == 0 else 0
            c += Vector((rnd.uniform(-off, off), rnd.uniform(-off, off), -off * 0.6))
            r = [0.0062, 0.013, 0.03, 0.036][d]
            k.ball(r, c, rnd.choice(["#d9b451", "#cda43f", "#e0c06a"]), "leaf",
                   (1.1, 1.1, 1.5) if d == 0 else (1.5, 1.5, 1), 1)


def ginger(k, d, rnd, stage):
    grown = GROWN[stage]
    shoots = [[2, 2, 2, 2], [5, 5, 4, 3], [9, 8, 6, 4]][stage][d]
    leaves = [[4, 4, 3, 2], [8, 6, 5, 3], [11, 9, 6, 3]][stage][d]
    for s in range(shoots):
        turn = around(s, rnd, 0.3)
        out = 0.1 * grown * math.sqrt(s / shoots)
        foot = Vector((math.cos(turn) * out, math.sin(turn) * out, 0))
        tall = 0.72 * grown * rnd.uniform(0.82, 1.08)
        lean = 0.07 + 0.2 * s / shoots
        top = foot + Vector((math.cos(turn) * tall * lean, math.sin(turn) * tall * lean, tall))
        mid = foot.lerp(top, 0.5) - Vector((math.cos(turn), math.sin(turn), 0)) * 0.02 * grown
        if d < 3:
            k.tube([foot, mid, top], [0.0055, 0.0065, 0.009][d] * (0.5 + 0.5 * grown), "#8fae55", "leaf",
                   [5, 4, 3][d], [4, 2, 1][d])
        # Leaves stand in two ranks, on opposite sides of the shoot.
        plane = turn + 1.3
        for i in range(leaves):
            t = 0.2 + 0.8 * i / max(1, leaves - 1)
            at = foot.lerp(top, t)
            leaf(k, at, plane + (math.pi if i % 2 else 0) + rnd.uniform(-0.25, 0.25),
                 (0.235 - 0.05 * abs(t - 0.6)) * grown * rnd.uniform(0.9, 1.1),
                 (0.03 if d < 2 else 0.045 if d == 2 else 0.085) * (0.5 + 0.5 * grown), 0.55 + 0.45 * t, 0.85,
                 [HIGH, MID, LOW, LOW][d], widest=0.4, fold=0.24, base=0.74, tip=1.03)


def turmeric(k, d, rnd, stage):
    grown = GROWN[stage]
    n = [[4, 4, 3, 3], [8, 7, 6, 4], [14, 12, 9, 6]][stage][d]
    for i in range(n):
        inner = i / n
        turn = around(i, rnd, 0.3)
        foot = 0.06 * grown * (1 - inner)
        at = (math.cos(turn) * foot, math.sin(turn) * foot, 0)
        leaf(k, at, turn, (0.78 - 0.1 * inner) * grown * rnd.uniform(0.9, 1.08),
             (0.15 if d < 3 else 0.2) * grown, 1.12 + inner * 0.36, 0.9 - inner * 0.45,
             [HERO, MID, LOW, LOW][d], stalk=0.34 if d < 2 else 0, widest=0.52, fold=0.2,
             ruffle=0.07, waves=2, base=0.72, tip=1.03)
    if stage == FULL and d < 2:
        # The flower stands low between the leaves: a pale cone of overlapping cups.
        k.rod((0.02, 0, 0), (0.02, 0, 0.2), 0.007, "#9dbb63", "leaf", sides=5)
        for i in range(16 if d == 0 else 6):
            t = i / (16 if d == 0 else 6)
            pale = srgb("#dfe9c4") if t < 0.62 else srgb("#f0d9e2")
            leaf(k, (0.02, 0, 0.17 + t * 0.12), i * 2.4, 0.06 * (1 - t * 0.4), 0.042, 0.95, -0.25,
                 MID if d == 0 else LOW, widest=0.6, fold=0.4, base=0.9, tint=0.0, hue=pale)


def onion(k, d, rnd, stage):
    grown = [0.3, 0.68, 1.0][stage]
    n = [[3, 3, 3, 3], [6, 6, 5, 4], [10, 9, 7, 5]][stage][d]
    top = 0.045 if stage == FULL else 0.02 * grown
    for i in range(n):
        inner = i / n
        turn = around(i, rnd, 0.35)
        length = (0.5 - 0.1 * inner) * grown * rnd.uniform(0.88, 1.1)
        if d == 3:
            leaf(k, (0, 0, top * 0.6), turn, length, 0.05 * grown, 1.0 + inner * 0.4, 0.4, LOW, base=0.75)
            continue
        quill(k, (0, 0, top), turn, length, [0.0085, 0.009, 0.012][d] * (0.4 + 0.6 * grown),
              1.02 + inner * 0.45, 0.75 - inner * 0.4, [7, 5, 3][d], [9, 4, 2][d])
    if stage == FULL:
        # A red onion pushes itself half out of the soil.
        skin = "#a5476a"
        ribs = (lambda p: 0.012 * math.sin(math.atan2(p.y, p.x) * 14)) if d == 0 else None
        k.ball(0.044, (0, 0, 0.014), skin, "leaf", (1, 1, 0.84), [3, 2, 1, 1][d], 0.0, ribs)
        if d < 2:
            k.cyl(0.018, 0.034, (0, 0, 0.056), "#c98a9c", "leaf", r2=0.011, sides=8 if d == 0 else 5)


def garlic(k, d, rnd, stage):
    grown = [0.3, 0.68, 1.0][stage]
    n = [[3, 3, 3, 3], [6, 6, 5, 4], [9, 9, 7, 5]][stage][d]
    stem = 0.17 * grown
    if d < 3:
        k.cyl(0.0105 * (0.4 + 0.6 * grown), stem, (0, 0, stem / 2), "#c9d6a0", "leaf",
              r2=0.007 * (0.4 + 0.6 * grown), sides=[8, 5, 3][d])
    for i in range(n):
        t = i / max(1, n - 1)
        # Flat leaves, one to the left and one to the right.
        turn = (math.pi if i % 2 else 0) + rnd.uniform(-0.35, 0.35)
        leaf(k, (0, 0, stem * (0.3 + 0.7 * t)), turn, (0.42 - 0.08 * abs(t - 0.5)) * grown * rnd.uniform(0.9, 1.1),
             (0.026 if d < 2 else 0.036 if d == 2 else 0.06) * (0.5 + 0.5 * grown), 0.82 + 0.6 * t, 1.25 - 0.75 * t,
             [HIGH, MID, LOW, LOW][d], widest=0.3, fold=0.5, base=0.78, tip=1.02, hue=(0.96, 1.0, 1.06))
    if stage == FULL and d < 3:
        cloves = (lambda p: 0.05 * math.sin(math.atan2(p.y, p.x) * 7)) if d == 0 else None
        k.ball(0.03, (0, 0, 0.004), "#ece4dd", "leaf", (1, 1, 0.9), [3, 2, 1][d], 0.0, cloves)


def branches(rnd, count, tall, grown, nodes):
    """Stems of a bush, as lists of points from the ground up."""
    for i in range(count):
        turn = around(i, rnd, 0.3)
        inner = i / count
        out = (0.24 - 0.17 * inner) * grown
        high = tall * grown * (0.72 + 0.28 * inner) * rnd.uniform(0.93, 1.07)
        yield turn, [(math.cos(turn) * out * (t**1.3), math.sin(turn) * out * (t**1.3), high * t)
                     for t in (j / (nodes - 1) for j in range(nodes))]


def tomato(k, d, rnd, stage):
    grown = GROWN[stage]
    stems = [[2, 2, 2, 2], [4, 4, 4, 3], [6, 6, 5, 4]][stage][d]
    fine, small = [(HIGH, MID), (MID, LOW), (LOW, LOW), (LOW, LOW)][d]
    tall = 0.72
    fruit = 0
    for i, (turn, pts) in enumerate(branches(rnd, stems, tall, grown, 6)):
        if d < 2:
            k.tube(pts, 0.0055 * (0.4 + 0.6 * grown), "#86a052", "leaf", 5 - d, 2)
        for j in range(1, 6):
            if d == 3 and j not in (2, 4):
                continue
            if d == 2 and j == 1:
                continue
            a = turn + j * 2.4
            size = (0.25 - 0.012 * j) * grown
            if d >= 2:
                leaf(k, pts[j], a, size * (1.15 if d == 2 else 1.7), size * (0.85 if d == 2 else 1.3), 0.35, 0.5,
                     LOW, base=0.72)
                continue
            # One leaf is a stalk with pairs of smaller, ragged leaves and one at the end.
            tip = Vector(pts[j]) + Vector((math.cos(a) * size, math.sin(a) * size, size * 0.12))
            bend = Vector(pts[j]).lerp(tip, 0.5) + Vector((0, 0, size * 0.13))
            k.tube([pts[j], bend, tip], 0.0022, "#86a052", "leaf", 3, 2 if d == 0 else 1)
            for t, part in ((0.38, 0.62), (0.7, 0.8)):
                at = Vector(pts[j]).lerp(bend, t * 2) if t < 0.5 else bend.lerp(tip, t * 2 - 1)
                for side in (-1, 1):
                    leaf(k, at, a + side * 1.15, size * 0.54 * part, size * 0.32 * part, 0.15, 0.8, small,
                         widest=0.42, fold=0.22, ruffle=0.3, waves=3.5, base=0.78)
            leaf(k, tip, a, size * 0.5, size * 0.3, 0.05, 0.9, fine, widest=0.42, fold=0.22, ruffle=0.3,
                 waves=3.5, base=0.86)
        if stage != FULL:
            continue
        # Trusses hang on the outside, ripe below and green above.
        for j in (1, 2, 3):
            if (i + j) % 2:
                continue
            a = turn + (0.5 if j % 2 else -0.5)
            p = Vector(pts[j]) + Vector((math.cos(a) * 0.085, math.sin(a) * 0.085, -0.02))
            if d < 2:
                k.tube([pts[j], Vector(pts[j]).lerp(p, 0.6) + Vector((0, 0, 0.02)), p], 0.0021, "#8aa552", "leaf", 3, 2)
            for f in range([4, 3, 1, 1][d]):
                b = f * 2.1 + i
                r = [0.026, 0.028, 0.042, 0.05][d] * rnd.uniform(0.85, 1.1)
                at = p + Vector((math.cos(b) * 0.026, math.sin(b) * 0.026, -0.022 * f - 0.012))
                at.z = max(at.z, r * 0.9)
                ripe = ["#d2301f", "#c92a1c", "#dd5a2a"] if j < 3 else ["#a9bd5b", "#d98a3a", "#93b04e"]
                k.ball(r, at, ripe[fruit % 3], "leaf", (1, 1, 0.88), [2, 1, 1, 1][d])
                fruit += 1
                if d == 0:
                    for c in range(5):
                        leaf(k, (at.x, at.y, at.z + r * 0.84), c * 1.256 + f, 0.017, 0.006, 0.2, 0.6, LOW, tint=0.0,
                             hue=srgb("#6f963e"))
        if d < 2:
            flower(k, (pts[5][0] * 1.1, pts[5][1] * 1.1, pts[5][2] + 0.02), 0.013, "#f1d234", d, 5, "#d9a520", 0.1)


def eggplant(k, d, rnd, stage):
    grown = GROWN[stage]
    stems = [[2, 2, 2, 2], [4, 4, 4, 3], [6, 6, 5, 4]][stage][d]
    for i, (turn, pts) in enumerate(branches(rnd, stems, 0.68, grown, 5)):
        if d < 2:
            k.tube(pts, 0.0065 * (0.4 + 0.6 * grown), "#7b6f7e", "leaf", 5 - d, 2)
        for j in range(1, 5):
            if d == 3 and j % 2:
                continue
            for side in (0, 1) if d < 2 else (0,):
                a = turn + j * 2.2 + side * 2.7
                size = (0.23 - 0.018 * j) * grown * rnd.uniform(0.88, 1.08) * (1 if d < 3 else 1.5)
                leaf(k, pts[j], a, size * 1.2, size * 0.72, 0.5, 0.95, [HERO if side == 0 else HIGH, MID, LOW, LOW][d],
                     stalk=0.24 if d < 2 else 0, widest=0.42, fold=0.16, ruffle=0.16, waves=1.6, base=0.74, tip=1.0,
                     hue=(0.98, 1.0, 1.0))
        if stage != FULL:
            continue
        j = 2 if i % 2 else 1
        a = turn + 0.35
        top = Vector(pts[j]) + Vector((math.cos(a) * 0.1, math.sin(a) * 0.1, 0.03))
        long = 0.072
        at = top + Vector((0.004, 0, -long - 0.012))
        at.z = max(at.z, long + 0.004)
        if d < 2:
            k.tube([pts[j], Vector(pts[j]).lerp(top, 0.6) + Vector((0, 0, 0.025)), top, at + Vector((0, 0, long))],
                   0.0036, "#6d7a4a", "leaf", 4, 2)
        # Long purple fruit, thicker towards the bottom.
        k.ball(0.034, at, "#43204f" if i % 3 else "#5a2a66", "leaf", (1, 1, long / 0.034), [3, 2, 1, 1][d], 0.0,
               (lambda p: -0.16 * max(0, p.z)) if d < 2 else None)
        if d < 2:
            for c in range(5):
                leaf(k, (at.x, at.y, at.z + long * 0.97), c * 1.256, 0.036, 0.02, -0.25, 0.9, LOW, tint=0.0,
                     hue=srgb("#6f8a45"))
            flower(k, (pts[4][0] * 1.15, pts[4][1] * 1.15, pts[4][2] + 0.012), 0.022, "#a884cf", d, 5, "#efc535", 0.15)


CROPS = {"rice": rice, "ginger": ginger, "turmeric": turmeric, "onion": onion, "garlic": garlic,
         "tomato": tomato, "eggplant": eggplant}


def build_files():
    """Each crop with its models, one after the other: they end up in separate files."""
    for name, grow in CROPS.items():
        out = []
        for stage, label in enumerate(("seedling", "young", "full")):
            for d in range(4):
                k = Kit(f"{name}_{label}_{d}")
                grow(k, d, random.Random(7), stage)
                near = [0.05, 0.13, 0.2][stage]
                out.append(k.build(sharp=80, weighted=False, ao=0.62 if d < 3 else 0.45, ao_distance=near))
        yield name, out
