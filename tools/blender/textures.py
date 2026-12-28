"""Surface pictures, made from maths so there is nothing to license. All ground tiles repeat."""

import math
import os

import bpy
import numpy as np

RNG = np.random.default_rng(12)


def hexrgb(h):
    return np.array([int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)], "f")


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def cloud(n, power, lo=1, hi=None, seed=0, stretch=(1, 1)):
    """Repeating noise, 0..1. Higher `power` is smoother."""
    rng = np.random.default_rng(seed)
    f = np.fft.fft2(rng.standard_normal((n, n)))
    fy, fx = np.meshgrid(np.fft.fftfreq(n) * n * stretch[1], np.fft.fftfreq(n) * n * stretch[0], indexing="ij")
    r = np.hypot(fx, fy)
    r[0, 0] = 1
    amp = r ** (-power / 2)
    amp[r < lo] = 0
    if hi:
        amp[r > hi] = 0
    out = np.real(np.fft.ifft2(f * amp))
    out = (out - out.mean()) / out.std()
    return np.clip(out * 0.2 + 0.5, 0, 1)


def stones(n, count, seed, rmin, rmax):
    """Repeating rounded pebbles. Returns height 0..1, a random number per pebble, and a mask."""
    rng = np.random.default_rng(seed)
    height, ident = np.zeros((n, n), "f"), np.zeros((n, n), "f")
    for _ in range(count):
        cx, cy = rng.uniform(0, n, 2)
        r = rng.uniform(rmin, rmax) if rmin == rmax else rmin * (rmax / rmin) ** (rng.uniform() ** 1.8)
        squash, turn, ident_v = rng.uniform(0.6, 1), rng.uniform(0, math.pi), rng.uniform()
        k = int(r + 2)
        ys, xs = np.arange(int(cy) - k, int(cy) + k + 1), np.arange(int(cx) - k, int(cx) + k + 1)
        yy, xx = np.meshgrid(ys - cy, xs - cx, indexing="ij")
        u = xx * math.cos(turn) + yy * math.sin(turn)
        v = (-xx * math.sin(turn) + yy * math.cos(turn)) / squash
        a = np.arctan2(v, u)
        edge = r * (1 + 0.10 * np.sin(a * 3 + ident_v * 9) + 0.06 * np.sin(a * 5 + ident_v * 21))
        d = 1 - (np.hypot(u, v) / edge) ** 2
        h = np.sqrt(np.clip(d, 0, 1)) * (0.45 + 0.55 * r / rmax)
        iy, ix = np.ix_(ys % n, xs % n)
        win = h > height[iy, ix]
        height[iy, ix] = np.where(win, h, height[iy, ix])
        ident[iy, ix] = np.where(win, ident_v, ident[iy, ix])
    return height, ident, height > 0


def normal_map(h, strength):
    """Height to an OpenGL-style normal map (green points up the picture)."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.stack([-dx, dy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def save(path, rgb, quality=82, alpha=None):
    """Rows run top to bottom. WebP, because it is small and keeps the transparent leaves."""
    h, w = rgb.shape[:2]
    px = np.ones((h, w, 4), "f")
    px[..., :3] = np.clip(rgb, 0, 1)
    if alpha is not None:
        px[..., 3] = alpha
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=alpha is not None, float_buffer=False)
    img.alpha_mode = "CHANNEL_PACKED" if alpha is not None else "NONE"
    img.pixels.foreach_set(px[::-1].ravel())
    img.file_format = "WEBP"
    img.filepath_raw = path
    img.save(quality=quality)
    bpy.data.images.remove(img)
    print(f"  {os.path.basename(path)}: {os.path.getsize(path) // 1024} KB")


def ramp(t, colors):
    c = np.stack([hexrgb(h) for h in colors])
    x = np.clip(t, 0, 1) * (len(c) - 1)
    i = np.minimum(x.astype(int), len(c) - 2)
    f = (x - i)[..., None]
    return c[i] * (1 - f) + c[i + 1] * f


def soil(out):
    n = 1024
    big, mid, fine = cloud(n, 2.2, 2, 14, 1), cloud(n, 1.6, 8, 90, 2), cloud(n, 0.7, 60, None, 3)
    clods, cid, cm = stones(n, 1500, 4, 5, 26)
    crumbs, kid, _ = stones(n, 9000, 5, 2, 6)
    h = big * 0.35 + mid * 0.3 + clods * 0.5 + crumbs * 0.16 + fine * 0.10
    tone = 0.42 * (h - h.min()) / (h.max() - h.min()) + 0.3 * mid + 0.16 * fine + 0.12 * cid
    rgb = ramp(tone * 1.15 - 0.08, ["#2e1f14", "#4d3522", "#6d4e35", "#8c6a4a", "#a98863"])
    # A few pale stones and bits of straw.
    peb, pid, pm = stones(n, 90, 6, 3, 9)
    rgb = np.where((pm & (peb > clods * 0.7))[..., None], ramp(0.3 + peb * 0.5 + pid * 0.2, ["#7d7264", "#a89c8a", "#cdc3b1"]), rgb)
    h = np.maximum(h, peb * 0.8)
    rng = np.random.default_rng(7)
    for _ in range(260):
        x, y, a, length = rng.uniform(0, n), rng.uniform(0, n), rng.uniform(0, 3.14), rng.uniform(12, 46)
        t = np.arange(0, length, 0.5)
        xs, ys = (x + np.cos(a) * t + np.sin(t * 0.08) * 2).astype(int) % n, (y + np.sin(a) * t).astype(int) % n
        rgb[ys, xs] = rgb[ys, xs] * 0.35 + hexrgb("#c2a56c") * 0.65 * rng.uniform(0.8, 1.1)
        h[ys, xs] += 0.08
    save(f"{out}/soil.webp", rgb)
    save(f"{out}/soil_n.webp", normal_map(h, 7), 86)


def gravel(out):
    n = 1024
    base, bid, _ = stones(n, 7000, 11, 4, 11)
    top, tid, tm = stones(n, 1700, 12, 8, 22)
    h = np.maximum(base * 0.6, top)
    ident = np.where(top > base * 0.6, tid, bid)
    dust = cloud(n, 1.8, 2, 40, 13)
    rgb = ramp(ident * 0.75 + 0.12 * cloud(n, 0.5, 40, None, 14), ["#8d8371", "#b0a58f", "#c8bda5", "#a39c90", "#d8cfbb"])
    rgb *= (0.45 + 0.6 * smooth(h, 0.0, 0.55))[..., None]
    sand = ramp(dust, ["#a8997c", "#c6b797"])
    cover = smooth(dust - h * 0.55, 0.12, 0.42)[..., None]
    rgb = rgb * (1 - cover) + sand * (0.88 + 0.2 * cloud(n, 0.4, 80, None, 15))[..., None] * cover
    save(f"{out}/gravel.webp", rgb)
    save(f"{out}/gravel_n.webp", normal_map(h * (1 - cover[..., 0] * 0.8), 6), 86)


def grass(out):
    """Dense short grass seen from above, as thousands of overlapping blades."""
    n = 1024
    rng = np.random.default_rng(21)
    rgb = ramp(cloud(n, 1.4, 3, 60, 22), ["#3a3a20", "#4e4d2a", "#6b5f3a"])
    h = np.zeros((n, n), "f")
    shades = np.stack([hexrgb(c) for c in ("#5f7a35", "#6f8c3f", "#7d9a48", "#8ea653", "#a5a75d", "#547030")])
    patch = cloud(n, 2.4, 2, 9, 23)
    total = 30000
    for i in range(total):
        x, y = rng.uniform(0, n, 2)
        level = i / total
        length, a = rng.uniform(12, 34), rng.uniform(0, 6.283)
        bend = rng.uniform(-0.04, 0.04)
        t = np.arange(0, length, 0.7)
        ang = a + bend * t
        xs, ys = x + np.cumsum(np.cos(ang)) * 0.7, y + np.cumsum(np.sin(ang)) * 0.7
        dry = patch[int(y) % n, int(x) % n]
        c = shades[min(5, int(rng.uniform(0, 4.2) + (dry > 0.62) * 1.0))]
        light = (0.45 + 0.62 * level) * (0.72 + 0.42 * t / length)
        for w in (0, 1):
            ix, iy = (xs - np.sin(a) * w).astype(int) % n, (ys + np.cos(a) * w).astype(int) % n
            rgb[iy, ix] = c * (light * (1.0 - 0.18 * w))[:, None]
            h[iy, ix] = level * 0.8 + 0.2 * t / length
    save(f"{out}/grass.webp", rgb, 78)
    save(f"{out}/grass_n.webp", normal_map(h, 1.6), 80)


def concrete(out):
    n = 512
    base, fine = cloud(n, 2.0, 2, 40, 31), cloud(n, 0.3, 30, None, 32)
    pits, _, _ = stones(n, 500, 33, 1.5, 4)
    h = base * 0.25 + fine * 0.2 - pits * 0.35
    v = 0.74 + 0.30 * (base - 0.5) + 0.16 * (fine - 0.5) - pits * 0.16
    save(f"{out}/concrete.webp", np.stack([v, v * 0.995, v * 0.975], -1) * 1.12, 80)
    save(f"{out}/concrete_n.webp", normal_map(h, 3), 82)


def bark(out):
    n = 512
    ridges = cloud(n, 1.7, 3, 70, 41, (1, 5))
    fine = cloud(n, 0.8, 30, None, 42, (1, 3))
    h = np.abs(ridges - 0.5) * 2
    h = 1 - smooth(h, 0, 0.35) * 0.4 - (1 - smooth(h, 0, 0.08)) * 0.55 + fine * 0.2
    rgb = ramp((h - h.min()) / (h.max() - h.min()), ["#2d241b", "#55463a", "#7c6a58", "#9a8871"])
    save(f"{out}/bark.webp", rgb, 80)
    save(f"{out}/bark_n.webp", normal_map(h, 4), 82)


def leaf(out):
    """One broad leaf, base at the bottom. Near-white, because the app multiplies in the colour."""
    n = 512
    v, u = np.meshgrid(1 - (np.arange(n) + 0.5) / n, (np.arange(n) + 0.5) / n * 2 - 1, indexing="ij")
    s = np.abs(u)
    mid = np.exp(-(s / (0.022 + 0.03 * (1 - v))) ** 2)
    veins = np.zeros((n, n), "f")
    for i in range(13):
        start = 0.03 + i * 0.072
        d = v - (start + s * 0.30 + s * s * 0.10)
        veins += np.exp(-(d / (0.0055 * (1.25 - s * 0.7))) ** 2) * (1 - 0.6 * s)
    cells = np.abs(cloud(n, 1.0, 16, 90, 51) - 0.5) * 2
    net = 1 - smooth(cells, 0, 0.12)
    between = np.abs(np.sin((v - s * 0.30 - s * s * 0.1 - 0.03) / 0.072 * math.pi))
    h = between * 0.5 + cells * 0.12 - veins * 0.45 - mid * 0.9
    tone = 0.80 + 0.12 * between + 0.10 * (cloud(n, 2, 2, 20, 52) - 0.5) - 0.06 * net
    pale = np.clip(mid * 0.85 + veins * 0.42, 0, 1)[..., None]
    rgb = np.stack([tone * 0.96, tone, tone * 0.90], -1) * (1 - pale) + np.array([1.16, 1.12, 1.0]) * pale
    save(f"{out}/leaf.webp", np.clip(rgb * 0.92, 0, 1), 84)
    save(f"{out}/leaf_n.webp", normal_map(h, 5), 84)


def foliage(out):
    """A spray of tree leaves with see-through gaps, for the leaf cards of the trees."""
    n = 512
    rng = np.random.default_rng(61)
    rgb, alpha = np.zeros((n, n, 3), "f"), np.zeros((n, n), "f")
    yy, xx = np.mgrid[0:n, 0:n].astype("f")

    def stroke(x0, y0, x1, y1, w, c):
        k = 14
        for i in range(k * 8):
            t = i / (k * 8)
            x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            m = (xx - x) ** 2 + (yy - y) ** 2 < w * w
            rgb[m], alpha[m] = c, 1

    twigs = []
    for i in range(9):
        a = rng.uniform(0, 6.283)
        r = rng.uniform(150, 215)
        end = (n / 2 + math.cos(a) * r, n / 2 + math.sin(a) * r)
        stroke(n / 2, n / 2, *end, 2.2, hexrgb("#8a7a5e"))
        twigs.append((a, r))
    leaves = []
    for a, r in twigs:
        for j in range(17):
            t = rng.uniform(0.15, 1.08)
            leaves.append((n / 2 + math.cos(a) * r * t + rng.normal(0, 9), n / 2 + math.sin(a) * r * t + rng.normal(0, 9),
                           a + rng.choice([-1, 1]) * rng.uniform(0.3, 1.3)))
    rng.shuffle(leaves)
    for i, (x, y, a) in enumerate(leaves):
        length, w = rng.uniform(38, 58), rng.uniform(0.34, 0.46)
        dx, dy = xx - x, yy - y
        u = (dx * math.cos(a) + dy * math.sin(a)) / length
        v = (-dx * math.sin(a) + dy * math.cos(a)) / (length * w)
        half = np.sin(np.pi * np.clip(u, 0, 1) ** 0.8) * 0.62
        m = (u > 0) & (u < 1) & (np.abs(v) < half)
        shade = (0.66 + 0.34 * i / len(leaves)) * rng.uniform(0.86, 1.08)
        t = shade * (1 - 0.16 * (v > 0)) * (1 - 0.35 * np.exp(-(v / 0.05) ** 2)) + 0.18 * np.exp(-(v / 0.045) ** 2)
        side = np.abs(np.sin((u - np.abs(v) * 0.35) * 26)) * 0.07
        c = np.stack([t * 0.97 - side, t - side, (t - side) * 0.86], -1)
        rgb[m], alpha[m] = c[m], 1
    # Bleed the leaf colour outwards, so small far-away versions get no dark edges.
    solid = alpha > 0
    fill = rgb[solid].mean(0)
    rgb[~solid] = fill
    save(f"{out}/foliage.webp", np.clip(rgb, 0, 1), 86, alpha)


def cells(out):
    """Half-cut solar cells of one module, with fine silver lines and a gap in the middle."""
    w, h = 1536, 768
    x, y = np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)
    rgb = np.zeros((h, w, 3), "f") + hexrgb("#0b1222")
    cols, rows, edge, gap = 24, 6, 0.012, 0.010
    halfw = (1 - 2 * edge - gap) / 2
    right = x > 0.5
    u = np.where(right, x - 0.5 - gap / 2, x - edge) / halfw
    v = (y - edge * 2) / (1 - edge * 4)
    inside = (u > 0) & (u < 1) & (v > 0) & (v < 1)
    cu, cv = u * cols / 2, v * rows
    fu, fv = cu % 1, cv % 1
    ident = np.random.default_rng(71).uniform(0, 1, (rows + 1, cols + 2))
    ident = ident[np.clip(cv, 0, rows - 1).astype(int), (np.clip(cu, 0, cols / 2 - 1).astype(int) + right * 12)]
    # Cells are nearly touching, with clipped corners on the outer side of each half cell.
    du, dv = np.minimum(fu, 1 - fu), np.minimum(fv, 1 - fv)
    cell = inside & (du > 0.026) & (dv > 0.012) & ((du - 0.026) * 0.5 + (dv - 0.012) > 0.030)
    tone = 0.85 + 0.3 * ident
    base = ramp(0.35 + 0.25 * ident + 0.1 * fv, ["#0d1f49", "#15306b", "#1c3f86"]) * tone[..., None]
    rgb = np.where(cell[..., None], base, rgb)
    fingers = 0.10 * (np.sin(cu * 2 * math.pi * 14) > 0.55)
    rgb = np.where(cell[..., None], rgb * (1 + fingers[..., None]), rgb)
    bus = np.abs(((fv * 9) % 1) - 0.5) < 0.045
    rgb = np.where((inside & bus)[..., None], hexrgb("#8d9cb8") * 0.92, rgb)
    save(f"{out}/cells.webp", rgb, 88)


def mesh_wire(out):
    """Welded wire mesh, 25 cm of it: 5 x 2.5 cm openings."""
    n = 256
    y, x = np.mgrid[0:n, 0:n] / n
    a = np.minimum((x * 5) % 1, 1 - (x * 5) % 1) / 5
    b = np.minimum((y * 5) % 1, 1 - (y * 5) % 1) / 5
    wire = np.maximum(smooth(-a, -0.013, -0.007), smooth(-b, -0.013, -0.007))
    rgb = np.zeros((n, n, 3), "f") + hexrgb("#5c7a66")
    save(f"{out}/mesh.webp", rgb, 90, wire)


def build_all(out):
    os.makedirs(out, exist_ok=True)
    for make in (soil, gravel, grass, concrete, bark, leaf, foliage, cells, mesh_wire):
        make(out)
