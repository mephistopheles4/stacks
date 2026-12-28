"""How much of the light on the main bookcase each switch gives (STACKS-59).

  blender -b --factory-startup --python-exit-code 1 -P packages/site/rooms/scriptorium/bake_books_light.py -- \\
      --room <folder>/room.blend --samples 256 --out <folder>

The page lights its books with its own live lights, so their dimming is measured here and not judged
by eye. A white sheet stands where the front of the books is and takes the light falling on it, once
for each state of `bake_switch.py`, before any film look. Writes <out>/books-light.json: the mean light
of each state, red, green and blue, and what is left of it as a share of `on`.
"""
import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import bake_group as bg  # noqa: E402
from bake_switch import OUT  # noqa: E402

UNIT = 0.3215  # metres in one unit of the page (room-data.json)
WIDTH, HEIGHT, DEPTH = 3.58 * UNIT, 4.48 * UNIT, 0.72 * UNIT  # the bookcase the bake stands in for

p = argparse.ArgumentParser()
p.add_argument("--room", required=True)
p.add_argument("--samples", type=int, required=True)
p.add_argument("--out", required=True)
args = p.parse_args(sys.argv[sys.argv.index("--") + 1:])

bpy.ops.wm.open_mainfile(filepath=os.path.abspath(args.room))
scene = bpy.context.scene
bg.card.use(scene)
scene.cycles.samples = args.samples

y = -DEPTH - 0.02
mesh = bpy.data.meshes.new("books_front")
half = WIDTH / 2
mesh.from_pydata([(-half, y, 0.05), (half, y, 0.05), (half, y, HEIGHT), (-half, y, HEIGHT)], [], [(0, 1, 2, 3)])
uv = mesh.uv_layers.new(name="light")
for loop, at in zip(uv.data, [(0, 0), (1, 0), (1, 1), (0, 1)]):
    loop.uv = at
sheet = bpy.data.objects.new("books_front", mesh)
scene.collection.objects.link(sheet)
if mesh.polygons[0].normal.y > 0:
    raise SystemExit("the sheet faces the wall")
material = bpy.data.materials.new("books_front")
material.use_nodes = True
image = bpy.data.images.new("books_front", 64, 64, float_buffer=True, is_data=True)
node = material.node_tree.nodes.new("ShaderNodeTexImage")
node.image = image
material.node_tree.nodes.active = node
mesh.materials.append(material)
bpy.ops.object.select_all(action="DESELECT")
sheet.select_set(True)
bpy.context.view_layer.objects.active = sheet

light = {}
for state, names in OUT.items():
    for name in OUT["none"]:
        bpy.data.objects[name].hide_render = name in names
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, margin=0)
    px = np.empty(64 * 64 * 4, dtype=np.float32)
    image.pixels.foreach_get(px)
    light[state] = px.reshape(-1, 4)[:, :3].mean(0)
    print(f"[books] {state}: {light[state].round(4).tolist()}", flush=True)
result = {
    state: {"light": [round(float(v), 5) for v in rgb], "left": round(float(rgb.sum() / light["on"].sum()), 4)}
    for state, rgb in light.items()
}
os.makedirs(args.out, exist_ok=True)
with open(os.path.join(args.out, "books-light.json"), "w", encoding="utf8", newline="\n") as f:
    json.dump(result, f, indent=2)
