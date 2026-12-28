"""STACKS-62: the reading corner as build_room.py leaves it just before its first bake, saved.

  blender -b --factory-startup --python-exit-code 1 -P packages/site/rooms/reading-corner/save_scene.py -- \
      <the arguments of build.json's bake command, with --out in a scratch folder and no --pack> --save-blend <file>

build_room.py builds and bakes in one run and saves only after its materials are gone, so this runs its
text up to the first unwrap. The served layouts come from the served GLB instead (bake_lights.py).
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.normpath(os.path.join(HERE, "..", "shared", "build_room.py"))
STOP = "for o in split_objs:\n    unwrap_packed(o)\n"

sys.path.insert(0, os.path.dirname(BUILD))
text = open(BUILD, encoding="utf-8").read()
assert text.count(STOP) == 1, "build_room.py's first unwrap moved"
g = {"__name__": "__main__", "__file__": BUILD}
exec(compile(text[: text.index(STOP)], BUILD, "exec"), g)

import bpy  # noqa: E402

for o in g["split_objs"]:
    o["bakes"] = "split"
for o, _ in g["lit"]:
    o["bakes"] = "lit"
for o in g["meshes"]:
    o["bakes"] = "atlas"
    high = g["chair_high"] if o is g["chair_obj"] else g["dress_high"].get(o.name)
    if high:  # what the shipped copy is baked from
        high["high_of"] = o.name
bpy.ops.wm.save_as_mainfile(filepath=g["args"].save_blend)
print("[lights] saved", g["args"].save_blend, flush=True)
