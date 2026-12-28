"""Builds the 3D models and surface pictures the web app loads.

    blender --background --factory-startup --python tools/blender/build.py -- <what> [output folder]

<what> is plants, hardware, yard or textures. Without an output folder it writes to public/.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True

import bpy  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1 :]
what = args[0]
out = args[1] if len(args) > 1 else os.path.join(HERE, "..", "..", "public")

for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob)
if bpy.context.scene.world is None:
    bpy.context.scene.world = bpy.data.worlds.new("World")

if what == "textures":
    import textures

    textures.build_all(os.path.join(out, "textures"))
else:
    module = __import__(what)
    objects = module.build_all()
    folder = os.path.join(out, "models")
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, f"{what}.glb")
    for ob in objects:
        ob.location = (0, 0, 0)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_attributes=True,
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_tangents=False,
        export_animations=False,
        export_materials="EXPORT",
        export_image_format="NONE",
    )
    print(f"{path}: {os.path.getsize(path) // 1024} KB")
