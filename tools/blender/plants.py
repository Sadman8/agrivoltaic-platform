"""Crops, grass, flowers and trees.

Every crop comes as a seedling, a half-grown plant and a full-grown one, and each of those in four
versions, from detail 0 (seen from a few steps away) to detail 3 (seen from across the field). Leaves are stored in near-white with a tint weight of 1, so the web app
can colour them by crop, soil moisture or plant health. Fruit, flowers and stems keep their own
colours (tint weight 0).
"""

import math
import random

from mathutils import Vector, noise

from kit import Kit, srgb


#: Leaf quality: rows along the leaf and columns across it.
HERO, HIGH, MID, LOW = range(4)
RES = [(14, 8), (7, 4), (4, 2), (0, 0)]


def leaf(
    k, at, turn, length, width, rise, droop, detail, stalk=0.0, widest=0.55, fold=0.18, ruffle=0.0,
    waves=5, base=0.62, tip=1.0, hue=(1, 1, 1), tint=1.0,
):
    """One curved leaf. `rise` is the angle it leaves the stem at, `droop` how far it bends over."""
    rows, cols = RES[detail]
    dx, dy = math.cos(turn), math.sin(turn)
    k_shape = math.log(0.5) / math.log(widest)
    phase = turn * 3.1 + length * 40

    def spine(t):
        steps = 8
        r = h = 0.0
        for i in range(steps):
            a = rise - droop * t * (i + 0.5) / steps
            r += math.cos(a) * length * t / steps
            h += math.sin(a) * length * t / steps
        return r, h, rise - droop * t

    def half_width(t):
        if t <= stalk:
            return width * 0.045
        u = (t - stalk) / (1 - stalk)
        return max(width * 0.02, width / 2 * math.sin(math.pi * u**k_shape) ** 0.72)

    verts, faces, uvs, cols_out = [], [], [], []

    def put(t, s):
        r, h, a = spine(t)
        w = half_width(t)
        bend = fold * abs(s) * w
        bend += ruffle * w * s * s * math.sin(t * waves * 6.28 + phase + (1.7 if s > 0 else 0))
        side = s * w
        out = r - math.sin(a) * bend
        verts.append(
            (at[0] + dx * out - dy * side, at[1] + dy * out + dx * side,
             at[2] + h + math.cos(a) * bend)
        )
        uvs.append((0.5 + s * 0.5, t))
        shade = base + (tip - base) * min(1, t * 1.25)
        if t < stalk:
            shade = min(1.15, shade * 1.5)
        cols_out.append(tuple(shade * c for c in hue))

    if detail == LOW:
        put(0.0, 0)
        put(0.55, -1)
        put(0.55, 1)
        put(1.0, 0)
        faces = [[0, 1, 3, 2]]
    else:
        for j in range(rows + 1):
            for i in range(cols + 1):
                put(j / rows, i / cols * 2 - 1)
        n = cols + 1
        for j in range(rows):
            for i in range(cols):
                a = j * n + i
                faces.append([a, a + 1, a + n + 1, a + n])
    k.add(verts, faces, "leaf", cols_out, tint, uvs)


def flower(k, at, r, color, detail, petals=5, center="#e9c33a", tilt=0.35):
    """Small open flower facing up."""
    n = 4 if detail < 2 else 1
    white = srgb(color)
    for i in range(petals):
        a = i / petals * 2 * math.pi
        dx, dy = math.cos(a), math.sin(a)
        verts, faces, cols = [at], [], [white]
        for j in range(n + 1):
            s = (j / n - 0.5) * 1.5
            rr = r * (1 if n == 1 else 1 - 0.35 * abs(s))
            verts.append((at[0] + dx * rr - dy * s * r * 0.6, at[1] + dy * rr + dx * s * r * 0.6,
                          at[2] + rr * tilt))
            cols.append(white)
        for j in range(n):
            faces.append([0, j + 1, j + 2])
        k.add(verts, faces, "leaf", cols, 0.0, [(0.02, 0.02)] * len(verts))
    if detail < 2:
        k.ball(r * 0.28, (at[0], at[1], at[2] + r * 0.1), center, "leaf", (1, 1, 0.6), 1)


SEEDLING, YOUNG, FULL = range(3)


def lettuce(k, d, rnd, stage):
    rings = [(8, 0.25, 0.23, 0.30, 0.45), (7, 0.22, 0.21, 0.72, 0.5), (6, 0.17, 0.17, 1.12, -0.25),
             (4, 0.12, 0.13, 1.35, -0.7)]
    if d == 2:
        rings = [(8, 0.25, 0.25, 0.35, 0), (6, 0.2, 0.2, 0.8, 0), (4, 0.15, 0.16, 1.2, 0)]
    if d == 3:
        rings = [(5, 0.26, 0.30, 0.55, 0)]
    if stage == YOUNG:
        rings = [(6, 0.165, 0.13, 0.42, 0.5), (5, 0.14, 0.12, 0.85, 0.35), (3, 0.10, 0.09, 1.2, -0.2)]
        if d == 3:
            rings = [(5, 0.18, 0.19, 0.55, 0)]
    if stage == SEEDLING:
        rings = [(4, 0.068, 0.042, 0.45, 0.4), (2, 0.045, 0.03, 1.0, 0.2)]
        if d == 3:
            rings = [(4, 0.07, 0.06, 0.6, 0)]
    for r, (n, length, width, rise, droop) in enumerate(rings):
        for i in range(n):
            leaf(k, (0, 0, 0.012 + r * 0.012), i / n * 6.283 + r * 0.7 + rnd.uniform(-0.15, 0.15),
                 length * rnd.uniform(0.9, 1.1), width, rise * rnd.uniform(0.9, 1.1), droop,
                 [HERO, MID, LOW, LOW][d],
                 widest=0.68, fold=0.25, ruffle=0.26, waves=3.2, base=0.9, tip=1.0 + r * 0.06,
                 hue=(1 + r * 0.04, 1, 0.92 - r * 0.05))


def spinach(k, d, rnd, stage):
    n = [[5, 5, 4, 3], [10, 9, 7, 5], [17, 14, 11, 6]][stage][d]
    reach = [0.075, 0.195, 0.29][stage]
    if stage == SEEDLING and d < 3:
        # The first two leaves of a spinach seedling are long and narrow.
        for a in (0.6, 3.7):
            leaf(k, (0, 0, 0.01), a, 0.062, 0.009, 0.35, 0.3, [MID, MID, LOW][d], base=0.8)
    for i in range(n):
        inner = i / n
        leaf(k, (0, 0, 0.01), i * 2.4 + rnd.uniform(-0.2, 0.2), reach * (1 - inner * 0.34),
             reach * 0.43,
             0.5 + inner * 0.75, 0.6, [HERO, MID, LOW, LOW][d], stalk=0.42 if d < 2 else 0, widest=0.45, fold=0.3,
             ruffle=0.1, waves=2.2, base=0.7, tip=1.0)


def strawberry(k, d, rnd, stage):
    stems = [[4, 4, 3, 3], [8, 7, 5, 4], [14, 11, 8, 5]][stage][d]
    grown = [0.32, 0.66, 1.0][stage]
    for i in range(stems):
        a = i * 2.4 + rnd.uniform(-0.2, 0.2)
        reach = (0.08 + 0.13 * (1 - i / stems)) * grown
        height = (0.10 + 0.11 * (i / stems)) * grown
        tip = (math.cos(a) * reach, math.sin(a) * reach, height)
        if d < 2:
            k.tube([(0, 0, 0.01), (tip[0] * 0.35, tip[1] * 0.35, height * 0.75), tip], 0.0028 * (0.4 + 0.6 * grown),
                   "#8aa552", "leaf", 4 if d == 0 else 3, 3 if d == 0 else 1)
        if d == 3:
            leaf(k, (0, 0, 0.05 * grown), a, 0.24 * grown, 0.19 * grown, 0.5, 0, LOW, base=0.7)
            continue
        for j in (-1, 0, 1):
            leaf(k, tip, a + j * 1.25, 0.105 * grown, 0.092 * grown, 0.35, 0.75, [HIGH, MID, LOW][d], widest=0.6, fold=0.3,
                 ruffle=0.14, waves=5, base=0.8, tip=1.0)
    if stage != FULL:
        return
    for i in range([7, 4, 0, 0][d]):
        a = i * 1.12 + 0.5
        r = 0.17 + 0.03 * rnd.random()
        at = (math.cos(a) * r, math.sin(a) * r, 0.032)
        ripe = "#c81f26" if i % 3 else "#e8a57c"
        if d < 2:
            k.tube([(0, 0, 0.06), (at[0] * 0.7, at[1] * 0.7, 0.11), (at[0], at[1], 0.062)], 0.0018,
                   "#8aa552", "leaf", 3, 3)
            k.ball(0.021, at, ripe, "leaf", (0.92, 0.92, 1.25), 2 if d == 0 else 1, 0.0,
                   lambda p: 0.0 if p.z > 0 else p.z * 0.22)
            for j in range(5):
                leaf(k, (at[0], at[1], at[2] + 0.022), j * 1.256, 0.017, 0.009, 0.25, 0.5, LOW,
                     tint=0.0, hue=srgb("#7fa348"))
        else:
            k.ball(0.022, at, ripe, "leaf", (1, 1, 1.2), 1)
    for i in range([3, 2, 0, 0][d]):
        a = i * 2.2 + 1.4
        at = (math.cos(a) * 0.1, math.sin(a) * 0.1, 0.215)
        flower(k, at, 0.017, "#ffffff", d)


def broccoli(k, d, rnd, stage):
    n = [[4, 4, 4, 3], [7, 7, 6, 4], [11, 9, 7, 5]][stage][d]
    grown = [0.27, 0.68, 1.0][stage]
    for i in range(n):
        inner = i / n
        leaf(k, (0, 0, (0.05 + inner * 0.09) * grown), i * 2.4, (0.46 - inner * 0.16) * grown,
             (0.20 - inner * 0.03) * grown,
             0.62 + inner * 0.5, 1.1 - inner * 0.5, [HERO, MID, LOW, LOW][d], stalk=0.22 if d < 2 else 0.0, widest=0.55,
             fold=0.22, ruffle=0.22, waves=3, base=0.78, tip=0.98, hue=(0.95, 1.0, 1.04))
    if d < 3:
        tall = 0.2 if stage == FULL else 0.11 * grown
        k.cyl(0.02 * grown, tall, (0, 0, tall / 2), "#9db58a", "leaf", sides=[10, 8, 3][d])
    if stage != FULL:
        return
    if d >= 2:
        k.ball(0.095, (0, 0, 0.235), "#4f7a4c", "leaf", (1, 1, 0.62), 1 if d == 2 else 0, 0.25)
        return
    count = 60 if d == 0 else 9
    for i in range(count):
        z = 1 - i / count * 0.92
        r = math.sqrt(max(0, 1 - z * z))
        a = i * 2.39996
        at = (math.cos(a) * r * 0.092, math.sin(a) * r * 0.092, 0.205 + z * 0.062)
        size = (0.021 if d == 0 else 0.046) * rnd.uniform(0.85, 1.15)
        tone = rnd.choice(["#4b7846", "#55834d", "#446f45", "#5d8b52"])
        k.ball(size, at, tone, "leaf", (1, 1, 0.9), 2 if d == 0 and i < 34 else 1, 0.25,
               lambda p: 0.16 * noise.noise(Vector(p) * 4.2 + Vector(at) * 90))


def potato(k, d, rnd, stage):
    stems = [[3, 3, 3, 3], [6, 6, 5, 4], [10, 8, 7, 6]][stage][d]
    grown = [0.26, 0.66, 1.0][stage]
    nodes = 3 if stage == SEEDLING else 5
    fine = [HIGH, MID, LOW, LOW][d]
    for i in range(stems):
        a = i * 2.4
        inner = i / stems
        length = 0.42 * grown * rnd.uniform(0.9, 1.1)
        rise = 1.15 + inner * 0.3 if stage == SEEDLING else 0.75 + inner * 0.7
        pts = []
        for j in range(nodes):
            t = j / (nodes - 1)
            ang = rise - 0.45 * t
            pts.append((math.cos(a) * math.cos(ang) * length * t, math.sin(a) * math.cos(ang) * length * t,
                        0.02 * grown + math.sin(ang) * length * t))
        if d == 3:
            leaf(k, (0, 0, 0.06 * grown), a, 0.44 * grown, 0.27 * grown, rise, 0.4, LOW, base=0.65)
            continue
        if d < 2:
            k.tube(pts, 0.0045 * (0.4 + 0.6 * grown), "#7f9a55", "leaf", 4, 2)
        for j in range(1, nodes):
            for side in (-1, 1):
                if d == 2 and j % 2:
                    continue
                leaf(k, pts[j], a + side * 1.15, (0.145 - j * 0.009) * grown, 0.092 * grown, 0.25, 0.6, fine, widest=0.48,
                     fold=0.2, ruffle=0.12, waves=2.5, base=0.8, tip=1.0)
        leaf(k, pts[-1], a, 0.16 * grown, 0.105 * grown, 0.3, 0.8, fine, widest=0.5, fold=0.2, ruffle=0.12, waves=2.5,
             base=0.85)
        if stage == FULL and i % 3 == 0 and d < 2:
            for j in range(3):
                flower(k, (pts[-1][0] + rnd.uniform(-0.03, 0.03), pts[-1][1] + rnd.uniform(-0.03, 0.03),
                           pts[-1][2] + 0.05), 0.019, "#e9dcf4", d)


CANE = 1.62


def cane(k, d, rnd):
    """The bamboo cane a bean climbs. It stands from planting day, so it is a model of its own."""
    k.rod((0, 0, 0), (0.0, 0, CANE), 0.0095, "#b79a63", "leaf", 0.007, [8, 4, 3][d])
    if d == 0:
        for z in (0.32, 0.68, 1.02, 1.34):
            k.torus(0.0098, 0.0022, (0, 0, z), "#8e7446", "leaf", n=8, m=4)


def bean(k, d, rnd, stage):
    if stage == SEEDLING:
        # Beans come up with two broad leaves, then the first three-part leaf.
        top = (0.03, 0.0, 0.085)
        if d < 3:
            k.tube([(0.03, 0, 0), (0.032, 0, 0.05), top], 0.0032, "#93b455", "leaf", [5, 4, 3][d], 2)
        for a in (0.3, 3.4):
            leaf(k, top, a, 0.075, 0.066, 0.3, 0.7, [HIGH, MID, LOW, LOW][d], widest=0.4, fold=0.2,
                 base=0.85)
        if d < 2:
            tip = (0.03, 0.02, 0.135)
            k.rod(top, tip, 0.0018, "#93b455", "leaf", sides=3)
            for j in (-1, 0, 1):
                leaf(k, tip, 1.6 + j * 1.3, 0.042, 0.032, 0.5, 0.6, [HIGH, MID][d], widest=0.4,
                     fold=0.25, base=0.9)
        return
    height = CANE if stage == FULL else CANE * 0.52
    if d < 2:
        vine = [(math.cos(t * 1.5) * 0.02, math.sin(t * 1.5) * 0.02, 0.02 + t * 0.088)
                for t in range(18 if stage == FULL else 9)]
        k.tube(vine, 0.0038, "#86a354", "leaf", 4, 3)
    nodes = [27, 20, 13, 7][d] if stage == FULL else [13, 11, 7, 4][d]
    fine = [HIGH, MID, LOW, LOW][d]
    for i in range(nodes):
        t = i / (nodes - 1)
        a = i * 2.4
        z = (0.16 if stage == FULL else 0.08) + t * (height - 0.2)
        reach = 0.12 + 0.06 * math.sin(i * 1.9)
        size = 0.165 * (1 - t * 0.35)
        tip = (math.cos(a) * reach, math.sin(a) * reach, z + 0.03)
        if d == 3:
            leaf(k, (0, 0, z - 0.05), a, 0.32, 0.3, 0.3, 0, LOW, base=0.7)
            continue
        if d < 2:
            k.rod((0, 0, z - 0.01), tip, 0.0022, "#86a354", "leaf", sides=3)
        for j in (-1, 0, 1):
            leaf(k, tip, a + j * 1.35, size, size * 0.8, 0.15, 1.0, fine, widest=0.4, fold=0.18,
                 ruffle=0.06, waves=2, base=0.82)
        if stage == FULL and i % [2, 4, 99, 99][d] == 0 and t > 0.12:
            for j in range(2):
                b = a + 2.2 + j * 0.35
                p = (math.cos(b) * 0.05, math.sin(b) * 0.05, z)
                k.tube([p, (p[0] * 1.35, p[1] * 1.35, z - 0.07), (p[0] * 1.3, p[1] * 1.3, z - 0.15)],
                       0.0058, "#93b455", "leaf", 5, 3)
        if stage == FULL and d < 2 and i % 4 == 1:
            flower(k, (math.cos(a + 1) * 0.07, math.sin(a + 1) * 0.07, z + 0.02), 0.016, "#f7f1ff", d)


CROPS = {"lettuce": lettuce, "spinach": spinach, "strawberry": strawberry, "broccoli": broccoli,
         "potato": potato, "bean": bean}


def grass(k, d, rnd):
    for i in range(22 if d == 0 else 6):
        a = rnd.uniform(0, 6.28)
        r = rnd.uniform(0, 0.16)
        h = rnd.uniform(0.09, 0.25)
        w = rnd.uniform(0.006, 0.010) * (1 if d == 0 else 2.6)
        lean = rnd.uniform(0.2, 0.9)
        b = rnd.uniform(0, 6.28)
        x, y = math.cos(a) * r, math.sin(a) * r
        n = 3 if d == 0 else 1
        verts, cols, faces = [], [], []
        for j in range(n + 1):
            t = j / n
            out = lean * h * t * t
            cx, cy = x + math.cos(b) * out, y + math.sin(b) * out
            ww = w * (1 - t)
            shade = 0.5 + 0.6 * t
            for s in (-1, 1) if j < n else (0,):
                verts.append((cx - math.sin(b) * ww * s, cy + math.cos(b) * ww * s, h * t))
                cols.append((shade, shade, shade * 0.9))
        for j in range(n):
            if j < n - 1:
                faces.append([j * 2, j * 2 + 1, j * 2 + 3, j * 2 + 2])
            else:
                faces.append([j * 2, j * 2 + 1, j * 2 + 2])
        k.add(verts, faces, "leaf", cols, 1.0, [(0.02, 0.02)] * len(verts))


def wildflower(k, d, rnd):
    for s in range(3 if d == 0 else 2):
        x, y = rnd.uniform(-0.09, 0.09), rnd.uniform(-0.09, 0.09)
        h = rnd.uniform(0.28, 0.46)
        top = (x + rnd.uniform(-0.04, 0.04), y + rnd.uniform(-0.04, 0.04), h)
        k.rod((x, y, 0), top, 0.0028 if d == 0 else 0.005, "#6f8f45", "leaf", sides=3)
        petals = 8 if d == 0 else 4
        for i in range(petals):
            leaf(k, top, i / petals * 6.283, 0.042, 0.026 if d == 0 else 0.05, 0.3, 0.5,
                 MID if d == 0 else LOW, base=0.85, tint=1.0)
        if d == 0:
            k.ball(0.010, (top[0], top[1], h + 0.004), "#e2b52f", "leaf", (1, 1, 0.6), 1)
            for i in range(3):
                leaf(k, (x, y, h * 0.2 * (i + 1)), i * 2.2, 0.13, 0.018, 0.6, 0.8, MID, tint=0.0,
                     hue=srgb("#7d9c50"))


def tree(wood, crown, d, rnd, height, spread, levels, card, per_tip, drop=0.0):
    """Branches grow by splitting; clusters of leaves sit on the tips and are lit like one crown."""
    tips = []

    def grow(start, direction, length, radius, level):
        end = start + direction * length
        mid = start + direction * length * 0.5 + Vector(
            (rnd.uniform(-1, 1), rnd.uniform(-1, 1), 0)) * length * 0.06
        sides = max(4, 9 - (levels - level) * 2)
        if level >= (0 if d == 0 else 1):
            wood.rod(start, mid, radius, "#ffffff", "bark", radius * 0.84, sides)
            wood.rod(mid, end, radius * 0.84, "#ffffff", "bark", radius * 0.68, sides)
        if level == 0:
            tips.append(end)
            return
        if level == 1:
            tips.append(mid)
        for i in range(rnd.randint(3, 4)):
            a = i * 2.2 + rnd.uniform(-0.4, 0.4)
            out = Vector((math.cos(a), math.sin(a), 0)) * spread
            next_dir = (direction + out * rnd.uniform(0.7, 1.15) + Vector((0, 0, 0.22 - drop)))
            grow(end, next_dir.normalized(), length * rnd.uniform(0.62, 0.8), radius * 0.62, level - 1)

    grow(Vector((0, 0, -0.1)), Vector((rnd.uniform(-0.05, 0.05), rnd.uniform(-0.05, 0.05), 1)).normalized(),
         height * 0.34, height * 0.032, levels)

    center = sum(tips, Vector()) / len(tips)
    reach = max((t - center).length for t in tips) + card
    for tip in tips:
        for _ in range(per_tip if d == 0 else max(1, per_tip // 3)):
            size = card * rnd.uniform(0.8, 1.25) * (1 if d == 0 else 1.7)
            c = tip + Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 0.8))) * card * 0.45
            n = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0.6, 1))).normalized()
            u = n.orthogonal().normalized()
            v = n.cross(u)
            deep = min(1.0, (c - center).length / reach)
            shade = (0.42 + 0.62 * deep) * rnd.uniform(0.9, 1.1)
            corners = [c - u * size / 2 - v * size / 2, c + u * size / 2 - v * size / 2,
                       c + u * size / 2 + v * size / 2, c - u * size / 2 + v * size / 2]
            crown.add(corners, [[0, 1, 2, 3]], "card", [(shade, shade, shade * 0.96)] * 4, 1.0,
                      [(0, 0), (1, 0), (1, 1), (0, 1)])
    return center


def round_normals(ob, center):
    """Points every leaf card's shading outwards, so a crown is lit like a soft ball."""
    me = ob.data
    normals = [((v.co - center).normalized() + Vector((0, 0, 0.35))).normalized()[:]
               for v in me.vertices]
    me.normals_split_custom_set_from_vertices(normals)


def build_all():
    out = []
    for name, grow in CROPS.items():
        for stage, label in enumerate(("seedling", "young", "full")):
            for d in range(4):
                k = Kit(f"{name}_{label}_{d}")
                grow(k, d, random.Random(7), stage)
                near = [0.05, 0.13, 0.2][stage]
                out.append(k.build(sharp=80, weighted=False, ao=0.62 if d < 3 else 0.45, ao_distance=near))
    for d in range(3):
        k = Kit(f"cane_{d}")
        cane(k, d, random.Random(1))
        out.append(k.build(sharp=80, weighted=False, ao=0.0))
    for name, grow in (("grass", grass), ("wildflower", wildflower)):
        for d in range(2):
            k = Kit(f"{name}_{d}")
            grow(k, d, random.Random(3))
            out.append(k.build(sharp=80, weighted=False, ao=0.0))
    kinds = {
        "oak": dict(height=6.4, spread=0.95, levels=3, card=1.05, per_tip=6),
        "poplar": dict(height=9.5, spread=0.42, levels=3, card=0.95, per_tip=6),
        "olive": dict(height=4.2, spread=1.05, levels=3, card=0.66, per_tip=7, drop=0.1),
    }
    for name, args in kinds.items():
        for d in range(2):
            wood, crown = Kit(f"{name}_wood_{d}"), Kit(f"{name}_leaves_{d}")
            center = tree(wood, crown, d, random.Random(len(name) * 13), **args)
            out.append(wood.build(sharp=60, weighted=False, ao=0.5, ao_distance=0.5))
            leaves = crown.build(sharp=180, weighted=False, ao=0.0)
            round_normals(leaves, center)
            out.append(leaves)
    return out
