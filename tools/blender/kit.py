"""Small modelling kit used by every script here.

Units are metres. Blender axes: +X is east, +Y is north, +Z is up. The glTF exporter turns that
into the web scene's axes (+Y up, +Z south).
"""

import math

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

MATERIALS = {}


def srgb(hex_color):
    """'#rrggbb' to linear RGB, which is what vertex colours store."""
    out = []
    for i in (1, 3, 5):
        c = int(hex_color[i : i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def material(name):
    if name not in MATERIALS:
        MATERIALS[name] = bpy.data.materials.new(name)
    return MATERIALS[name]


class Kit:
    """Collects parts and turns them into one mesh with colours, tint weights and UVs."""

    def __init__(self, name):
        self.name = name
        self.verts, self.colors, self.tints = [], [], []
        self.faces, self.uvs, self.mats, self.smooth = [], [], [], []
        self.slots = []

    # ---- raw geometry -------------------------------------------------------------------

    def add(self, verts, faces, mat, color, tint=0.0, uvs=None, smooth=True, matrix=None):
        """`color` is one hex string, or one linear RGB tuple per vertex."""
        base = len(self.verts)
        pts = [Vector(v) for v in verts]
        if matrix is not None:
            pts = [matrix @ p for p in pts]
        self.verts.extend(pts)
        if isinstance(color, str):
            self.colors.extend([srgb(color)] * len(pts))
        else:
            self.colors.extend(color)
        self.tints.extend(tint if isinstance(tint, list) else [tint] * len(pts))
        if mat not in self.slots:
            self.slots.append(mat)
        slot = self.slots.index(mat)
        for i, f in enumerate(faces):
            self.faces.append([base + v for v in f])
            self.mats.append(slot)
            self.smooth.append(smooth)
            if uvs is not None:
                self.uvs.append([uvs[v] for v in f])
            else:
                # Box projection in metres, so textures keep their real size.
                a, b, c = pts[f[0]], pts[f[1]], pts[f[2]]
                n = (b - a).cross(c - a)
                k = max(range(3), key=lambda j: abs(n[j]))
                u, v = [(1, 2), (0, 2), (0, 1)][k]
                self.uvs.append([(pts[q][u], pts[q][v]) for q in f])
        return self

    def _from_bmesh(self, bm, mat, color, tint, matrix, smooth=True):
        bm.verts.index_update()
        verts = [v.co.copy() for v in bm.verts]
        faces = [[v.index for v in f.verts] for f in bm.faces]
        bm.free()
        return self.add(verts, faces, mat, color, tint, None, smooth, matrix)

    @staticmethod
    def place(loc=(0, 0, 0), rot=(0, 0, 0)):
        """Rotation in degrees."""
        return Matrix.Translation(loc) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()

    # ---- shapes -------------------------------------------------------------------------

    def box(self, size, loc, color, mat="paint", rot=(0, 0, 0), bevel=0.012, seg=2, tint=0.0):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=size, verts=bm.verts)
        bevel = min(bevel, min(size) * 0.45)
        if bevel > 0 and seg > 0:
            bmesh.ops.bevel(
                bm,
                geom=bm.edges[:],
                offset=bevel,
                offset_type="OFFSET",
                segments=seg,
                profile=0.5,
                affect="EDGES",
            )
        return self._from_bmesh(bm, mat, color, tint, self.place(loc, rot))

    def cyl(
        self, r, h, loc, color, mat="paint", rot=(0, 0, 0), r2=None, sides=24, bevel=0.0, seg=2,
        tint=0.0,
    ):
        """Cylinder or cone along local Z, centred on `loc`. `r2` is the top radius."""
        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm, cap_ends=True, segments=sides, radius1=r, radius2=r if r2 is None else r2, depth=h
        )
        if bevel > 0:
            rims = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-5]
            bmesh.ops.bevel(
                bm, geom=rims, offset=bevel, offset_type="OFFSET", segments=seg, profile=0.5,
                affect="EDGES",
            )
        return self._from_bmesh(bm, mat, color, tint, self.place(loc, rot))

    def rod(self, a, b, r, color, mat="metal", r2=None, sides=10, tint=0.0):
        """Cylinder from point `a` to point `b`."""
        a, b = Vector(a), Vector(b)
        d = b - a
        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm, cap_ends=True, segments=sides, radius1=r, radius2=r if r2 is None else r2,
            depth=d.length,
        )
        m = Matrix.Translation((a + b) / 2) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        return self._from_bmesh(bm, mat, color, tint, m)

    def ball(self, r, loc, color, mat="paint", scale=(1, 1, 1), sub=2, tint=0.0, bumps=None):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
        if bumps:
            for v in bm.verts:
                v.co *= 1 + bumps(v.co / r)
        bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
        return self._from_bmesh(bm, mat, color, tint, Matrix.Translation(loc))

    def torus(self, big, small, loc, color, mat="paint", rot=(0, 0, 0), n=32, m=10, arc=360):
        """Ring around local Z; `arc` below 360 leaves it open."""
        closed = arc >= 360
        steps = n if closed else n + 1
        verts, faces = [], []
        for i in range(steps):
            a = math.radians(arc) * i / n
            for j in range(m):
                b = 2 * math.pi * j / m
                r = big + small * math.cos(b)
                verts.append((r * math.cos(a), r * math.sin(a), small * math.sin(b)))
        for i in range(n):
            i2 = (i + 1) % steps
            for j in range(m):
                j2 = (j + 1) % m
                faces.append([i * m + j, i2 * m + j, i2 * m + j2, i * m + j2])
        return self.add(verts, faces, mat, color, matrix=self.place(loc, rot))

    def tube(self, points, r, color, mat="rubber", sides=6, samples=6, tint=0.0):
        """Smooth pipe or cable through the points."""
        p = [Vector(q) for q in points]
        path = []
        for i in range(len(p) - 1):
            p0, p1 = p[max(i - 1, 0)], p[i]
            p2, p3 = p[i + 1], p[min(i + 2, len(p) - 1)]
            for s in range(samples):
                t = s / samples
                path.append(
                    0.5
                    * (
                        2 * p1
                        + (p2 - p0) * t
                        + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                        + (3 * p1 - p0 - 3 * p2 + p3) * t**3
                    )
                )
        path.append(p[-1])
        verts, faces = [], []
        side = None
        for i, c in enumerate(path):
            d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            if side is None:
                side = d.orthogonal().normalized()
            side = (side - d * side.dot(d)).normalized()
            up = d.cross(side)
            for j in range(sides):
                a = 2 * math.pi * j / sides
                verts.append(c + (side * math.cos(a) + up * math.sin(a)) * r)
        for i in range(len(path) - 1):
            for j in range(sides):
                k = (j + 1) % sides
                a, b = i * sides, (i + 1) * sides
                faces.append([a + j, a + k, b + k, b + j])
        return self.add(verts, faces, mat, color, tint)

    def panel(self, w, h, loc, color, mat, rot=(0, 0, 0), nx=1, ny=1, uv=None):
        """Flat rectangle in local XZ facing -Y, with UVs 0..1 or scaled to metres by `uv`."""
        verts, uvs, faces = [], [], []
        su, sv = (1, 1) if uv is None else (w / uv, h / uv)
        for j in range(ny + 1):
            for i in range(nx + 1):
                verts.append(((i / nx - 0.5) * w, 0, (j / ny - 0.5) * h))
                uvs.append((i / nx * su, j / ny * sv))
        for j in range(ny):
            for i in range(nx):
                a = j * (nx + 1) + i
                faces.append([a, a + 1, a + nx + 2, a + nx + 1])
        return self.add(verts, faces, mat, color, 0.0, uvs, False, self.place(loc, rot))

    # ---- finish -------------------------------------------------------------------------

    def build(self, sharp=38, weighted=True, ao=1.0, ground=True, ao_distance=0.6):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([v[:] for v in self.verts], [], self.faces)
        for slot in self.slots:
            me.materials.append(material(slot))
        me.polygons.foreach_set("material_index", self.mats)
        me.polygons.foreach_set("use_smooth", self.smooth)
        uv = me.uv_layers.new(name="UVMap")
        uv.data.foreach_set("uv", np.array([c for f in self.uvs for c in f], "f").ravel())

        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        shade = bake_ao(ob, ground, ao_distance) if ao > 0 else np.ones(len(self.verts))
        shade = 1 - ao * (1 - shade)

        rgba = np.ones((len(self.verts), 4), "f")
        rgba[:, :3] = np.array(self.colors, "f") * shade[:, None]
        col = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        col.data.foreach_set("color", rgba.ravel())
        me.color_attributes.active_color = col
        me.color_attributes.render_color_index = 0
        if any(self.tints):
            tint = me.attributes.new("_TINT", "FLOAT", "POINT")
            tint.data.foreach_set("value", np.array(self.tints, "f"))

        me.set_sharp_from_angle(angle=math.radians(sharp))
        if weighted:
            mod = ob.modifiers.new("Normals", "WEIGHTED_NORMAL")
            mod.keep_sharp = True
        me.calc_loop_triangles()
        print(f"  {self.name}: {len(me.loop_triangles)} triangles")
        return ob


def bake_ao(ob, ground, distance):
    """Soft contact shadows, baked by Cycles and stored per vertex."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.world.light_settings.distance = distance
    floor = None
    if ground:
        fm = bpy.data.meshes.new("floor")
        fm.from_pydata([(-30, -30, -0.002), (30, -30, -0.002), (30, 30, -0.002), (-30, 30, -0.002)],
                       [], [(0, 1, 2, 3)])
        floor = bpy.data.objects.new("floor", fm)
        scene.collection.objects.link(floor)
    others = [o for o in scene.objects if o not in (ob, floor)]
    for o in others:
        o.hide_render = True

    me = ob.data
    target = me.color_attributes.new("AO", "FLOAT_COLOR", "POINT")
    me.color_attributes.active_color = target
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    data = np.empty(len(me.vertices) * 4, "f")
    me.color_attributes["AO"].data.foreach_get("color", data)
    me.color_attributes.remove(me.color_attributes["AO"])

    for o in others:
        o.hide_render = False
    if floor:
        bpy.data.objects.remove(floor)
    return np.clip(data.reshape(-1, 4)[:, 0], 0, 1)
