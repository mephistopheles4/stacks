"""Look at the scriptorium's models before a bake (STACKS-39).

  blender -b --factory-startup --python-exit-code 1 -P packages/site/rooms/scriptorium/render.py -- \
      --out <folder> [--samples 96] [--view=x,y,z,x,y,z] [--view=...]

With no --view it draws the start view as start.png. Each --view is a place to stand and a point to
look at, in metres, drawn as view-<n>.png. Keep the `=`: a place may start with a minus.
"""
import argparse
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402

import room  # noqa: E402

p = argparse.ArgumentParser()
p.add_argument("--out", required=True)
p.add_argument("--samples", type=int, default=96)
p.add_argument("--view", action="append", default=[])
args = p.parse_args(sys.argv[sys.argv.index("--") + 1:])

t = time.time()
room.build()
print(f"[room] built in {time.time() - t:.0f}s", flush=True)
scene = bpy.context.scene
scene.cycles.samples = args.samples
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1440, 1080
scene.render.image_settings.file_format = "PNG"
for i, view in enumerate(args.view or [None]):
    if view:
        q = [float(v) for v in view.split(",")]
        room.aim(q[:3], q[3:])
    scene.render.filepath = os.path.join(os.path.abspath(args.out), f"view-{i}.png" if view else "start.png")
    bpy.ops.render.render(write_still=True)
