"""TRIAL (STACKS-59): what one lamp gives a baked sheet, so the page can take it away again.

  blender -b --factory-startup --python-exit-code 1 -P packages/site/rooms/scriptorium/bake_switch.py -- \
      --room <folder>/room.blend --group props --lamp fire_desk_candle --samples 64 --res 1024 --out <folder>

Lays the group out as `bake_group.py` does, bakes it with the lamp burning and with it out, and writes
<out>/<group>-on.png and <group>-off.png, 16 bits, through the room's own look (AgX). The page needs only
off / on, a small picture: `ratio.mjs` makes it.
"""
import argparse
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import bake_group as bg  # noqa: E402

p = argparse.ArgumentParser()
p.add_argument("--room", required=True)
p.add_argument("--group", required=True, choices=bg.GROUPS)
p.add_argument("--lamp", required=True)
p.add_argument("--samples", type=int, required=True)
p.add_argument("--res", type=int, required=True)
p.add_argument("--out", required=True)
args = p.parse_args(sys.argv[sys.argv.index("--") + 1:])
out = os.path.abspath(args.out)
os.makedirs(out, exist_ok=True)

t0 = time.time()
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(args.room))
scene = bpy.context.scene
bg.card.use(scene)
lamp = bpy.data.objects[args.lamp]
objs = [bpy.data.objects[n] for n in bg.GROUPS[args.group]]
bpy.ops.object.select_all(action="DESELECT")
for o in objs:
    o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
sees = {o.name: bg.seen(o) for o in objs}
bg.unwrap(objs, sees, bg.ANGLE_OF.get(args.group, bg.ANGLE))
print(f"[switch] {args.group}: {bg.used(objs, sees):.0%} of the sheet used", flush=True)
t1 = time.time()

bg.SIZE = args.res  # the layout is made at the room's own size; only the picture is smaller
light = {}
for state in ("on", "off"):
    lamp.hide_render = state == "off"
    img = bg.bake(objs, args.samples)
    light[state] = bg.pixels(img)
    s = scene.render.image_settings
    s.file_format, s.color_mode, s.color_depth = "PNG", "RGB", "16"
    img.save_render(os.path.join(out, f"{args.group}-{state}.png"))
lit = light["on"].sum(1) > 1e-4
share = 1 - light["off"][lit].sum() / light["on"][lit].sum()
done = {"group": args.group, "share": round(float(share), 4), "layout_s": round(t1 - t0), "bakes_s": round(time.time() - t1),
        "samples": args.samples, "res": args.res}
with open(os.path.join(out, args.group + ".json"), "w", encoding="utf8", newline="\n") as f:
    json.dump(done, f)
print(f"[switch] {done}", flush=True)
