"""Builds the 3D models and surface pictures the web app loads.

    blender --background --factory-startup --python tools/blender/build.py -- <what> [output folder]

<what> is plants, crops, hardware, yard or textures. Without an output folder it writes to public/.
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


def export(name, objects):
    folder = os.path.join(out, "models")
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, f"{name}.glb")
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objects:
        ob.location = (0, 0, 0)
        ob.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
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


if what == "textures":
    import textures

    textures.build_all(os.path.join(out, "textures"))
elif what == "crops":
    import crops

    for name, objects in crops.build_files():
        export(name, objects)
        for ob in objects:
            bpy.data.objects.remove(ob)
else:
    export(what, __import__(what).build_all())
