"""What each switch's candles give a baked sheet, so the page can take it away again (STACKS-59).

  blender -b --factory-startup --python-exit-code 1 -P packages/site/rooms/scriptorium/bake_switch.py -- \
      --room <folder>/room.blend --group props --states on,stand,tall,wall,desk,none \
      --samples 32 --res 1024 --out <folder>

Lays the group out as `bake_group.py` does and bakes it once for each state: `on` with every candle
burning, a switch's name with that switch's candles out, `none` with every candle out. The window's
daylight stays in all of them. Writes <out>/<group>-<state>.png, 16 bits, through the room's own look
(AgX). `../shared/light_shares.mjs` turns these into the small pictures the page adds up.
"""
import argparse
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402

import bake_group as bg  # noqa: E402

# the lights each switch puts out, by their names in the saved scene
SWITCHES = {
    "stand": [f"fire_arm_candles[{i}]" for i in range(4)] + ["fire_middle_candle"],
    "desk": ["fire_desk_candle"],
    "tall": ["fire_tall_candle"],
    "wall": ["fire_wall_candle"],
}
OUT = {"on": [], **SWITCHES, "none": [n for names in SWITCHES.values() for n in names]}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--room", required=True)
    p.add_argument("--group", required=True, choices=bg.GROUPS)
    p.add_argument("--states", required=True)
    p.add_argument("--samples", type=int, required=True)
    p.add_argument("--res", type=int, required=True)
    p.add_argument("--out", required=True)
    args = p.parse_args(sys.argv[sys.argv.index("--") + 1:])
    out = os.path.abspath(args.out)
    os.makedirs(out, exist_ok=True)
    states = args.states.split(",")
    if unknown := [s for s in states if s not in OUT]:
        p.error(f"no such state: {unknown}")

    bpy.ops.wm.open_mainfile(filepath=os.path.abspath(args.room))
    scene = bpy.context.scene
    bg.card.use(scene)
    candles = {o.name for o in bpy.data.objects if o.type == "LIGHT" and o.name.startswith("fire_")}
    if candles != set(OUT["none"]):
        raise SystemExit(f"the scene's candles are not the switches' candles: {candles ^ set(OUT['none'])}")
    objs = [bpy.data.objects[n] for n in bg.GROUPS[args.group]]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    sees = {o.name: bg.seen(o) for o in objs}
    bg.unwrap(objs, sees, bg.ANGLE_OF.get(args.group, bg.ANGLE))
    print(f"[switch] {args.group}: {bg.used(objs, sees):.0%} of the sheet used", flush=True)

    bg.SIZE = args.res  # the layout is made at the room's own size; only the picture is smaller
    for state in states:
        t1 = time.time()
        for name in candles:
            bpy.data.objects[name].hide_render = name in OUT[state]
        img = bg.bake(objs, args.samples)
        s = scene.render.image_settings
        s.file_format, s.color_mode, s.color_depth = "PNG", "RGB", "16"
        img.save_render(os.path.join(out, f"{args.group}-{state}.png"))
        print(f"[switch] {args.group} {state}: {time.time() - t1:.0f}s", flush=True)


if __name__ == "__main__":
    main()
