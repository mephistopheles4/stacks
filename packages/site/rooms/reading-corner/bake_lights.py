"""STACKS-62: what each light a visitor can switch gives every sheet of the room, on the served room's own layout.

  blender -b --factory-startup --python-exit-code 1 -P packages/site/rooms/reading-corner/bake_lights.py -- \
      --room <room.blend> --served <served.glb, unpacked> --samples 192 --res 1024 --out <folder> [--only shell,lamp]

`save_scene.py` makes the room.blend. A rebake packs some atlases differently, so nothing is unwrapped here:
each served mesh is laid over the piece it was baked from and records that piece's light (selected to active)
into the UVs the page draws. The room is baked through "Standard", so light adds: one picture a switch gives
every mix of on and off. `rest` is the light nobody can switch off, and `night` is a faint cool light that the
page brings up when every switch is off. <out>/<piece>-<set>.f32 is linear RGB, bottom row first, and
<out>/books.json is what reaches the front of the books.
"""
import argparse
import json
import os
import re
import sys
import time

import bpy
import numpy as np
from mathutils import Vector

p = argparse.ArgumentParser()
p.add_argument("--room", required=True)
p.add_argument("--served", required=True)
p.add_argument("--samples", type=int, required=True)
p.add_argument("--res", type=int, required=True)
p.add_argument("--out", required=True)
p.add_argument("--only", default="")
args = p.parse_args(sys.argv[sys.argv.index("--") + 1:])
out = os.path.abspath(args.out)
os.makedirs(out, exist_ok=True)

# a set of light -> the lights in it, by the start of their names; `rest` is the world and what glows by itself
SETS = {"lamp": ("lamp_bulb",), "candle0": ("candle0",), "candle1": ("candle1",), "candle2": ("candle2",),
        "desk": ("bankers_lamp",), "chandelier": ("chandelier_light",), "rest": (), "night": ("night",)}
# the sheets a table candle visibly reaches: the others change by 4 of 255 or less, with every other light out
CANDLELIT = {"candles", "table", "chair", "lamp", "frames", "rug", "wallpaper", "shell", "walls", "chandelier"}
# what glows without being a light: material -> its set
GLOWS = {"lamp_glass": "lamp", "lamp_bulb": "lamp", "chandelier_flame": "chandelier", "glass": "desk"}
NIGHT = dict(at=(-1.0, -11.5, 8.5), to=(0.5, -1.0, 2.0), size=(7, 5), watts=900, colour=(0.42, 0.58, 1.0))

t0 = time.time()
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(args.room))
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = args.samples
scene.render.use_persistent_data = True
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "OPTIX"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type != "CPU"
scene.cycles.device = "GPU"

n = bpy.data.lights.new("night", "AREA")
n.shape, (n.size, n.size_y), n.energy, n.color = "RECTANGLE", NIGHT["size"], NIGHT["watts"], NIGHT["colour"]
night = bpy.data.objects.new("night", n)
night.location = NIGHT["at"]
night.rotation_euler = (Vector(NIGHT["to"]) - Vector(NIGHT["at"])).to_track_quat("-Z", "Y").to_euler()
night.visible_glossy = night.visible_camera = False
scene.collection.objects.link(night)

HIDDEN = ("visible_camera", "visible_diffuse", "visible_glossy", "visible_transmission",
          "visible_volume_scatter", "visible_shadow")
high_of = {o["high_of"]: o for o in scene.objects if o.get("high_of")}
source = {}
for o in list(scene.objects):
    if o.type == "MESH" and o.get("bakes"):
        kind = o["bakes"]
        if o.name in high_of:
            name = o.name
            bpy.data.objects.remove(o, do_unlink=True)  # the shipped copy; its high one stays
            source[name] = (high_of[name], kind)
        else:
            source[o.name] = (o, kind)

before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.served))
bpy.context.view_layer.update()
served = {}
for o in [o for o in bpy.data.objects if o not in before and o.type == "MESH"]:
    q = o
    while q and re.sub(r"\.\d+$", "", q.name) not in source:
        q = q.parent
    if q is None:
        print("[lights] no source for", o.name)
        o.hide_render = True
        continue
    for a in HIDDEN:
        setattr(o, a, False)
    # the packed mesh is in quantized units (a node scale of 0.002), and the cage is measured in the mesh's own
    mw = o.matrix_world.copy()
    o.parent = None
    o.data = o.data.copy()
    o.data.transform(mw)
    o.matrix_world.identity()
    served[re.sub(r"\.\d+$", "", q.name)] = o
print("[lights] not served:", sorted(set(source) - set(served)))

cd = bpy.data.cameras.new("site_camera")  # build_room.py's site_camera: glossy is seen from here
cd.sensor_fit, cd.angle_y = "VERTICAL", 0.6981317
cam = bpy.data.objects.new("site_camera", cd)
cam.location = (0.57, -9.1, 2.33)
cam.rotation_euler = (Vector((0, 0, 2.15)) - cam.location).to_track_quat("-Z", "Y").to_euler()
scene.collection.objects.link(cam)
scene.camera = cam

lights = {}
for o in scene.objects:
    if o.type == "LIGHT":
        for s, names in SETS.items():
            if o.name.startswith(names):
                lights[o.name] = s
                break
        else:
            raise SystemExit(f"[lights] {o.name} belongs to no set of lights")
print("[lights] lights", lights, flush=True)

glow = []  # (socket, its lit value, its set); a linked strength is cut at the shader's colour instead
for m in bpy.data.materials:
    for node in m.node_tree.nodes if m.node_tree else ():
        sock = {"BSDF_PRINCIPLED": "Emission Strength", "EMISSION": "Strength"}.get(node.type)
        if not sock:
            continue
        s = node.inputs[sock]
        colour = node.inputs["Emission Color" if node.type == "BSDF_PRINCIPLED" else "Color"]
        if not s.is_linked and (s.default_value == 0 or (not colour.is_linked and not any(colour.default_value[:3]))):
            continue
        if m.users == 0:
            continue
        of = GLOWS.get(re.sub(r"\.\d+$", "", m.name), "rest")  # an imported model's own glow stays with the rest
        s = colour if s.is_linked else s
        value = tuple(s.default_value) if s is colour else s.default_value
        glow.append((s, value, of))
        print("[lights] glow", m.name, of, value)
# the shade's glass only glows (hero_lamp.py), so with its bulb out it baked black: then it is plain amber glass
shades = []
for m in bpy.data.materials:
    if re.sub(r"\.\d+$", "", m.name) == "lamp_glass" and m.users:
        nt = m.node_tree
        lit_glass = next(n for n in nt.nodes if n.type == "EMISSION")
        plain = nt.nodes.new("ShaderNodeBsdfDiffuse")
        plain.inputs["Color"].default_value = (0.62, 0.36, 0.13, 1)
        shades.append((nt, lit_glass, plain, next(n for n in nt.nodes if n.type == "MIX_SHADER").inputs[1]))
background = scene.world.node_tree.nodes["Background"].inputs[1]
world = background.default_value


def light_only(which):
    for name, s in lights.items():
        bpy.data.objects[name].hide_render = s != which
    for s, value, of in glow:
        s.default_value = value if of == which else ((0, 0, 0, 1) if isinstance(value, tuple) else 0.0)
    for nt, lit_glass, plain, into in shades:
        nt.links.new((lit_glass if which == "lamp" else plain).outputs[0], into)
    background.default_value = world if which == "rest" else 0.0


def target(o, res):
    img = bpy.data.images.new("bake", res, res, float_buffer=True, alpha=False)
    m = bpy.data.materials.new("target")
    m.use_nodes = True
    t = m.node_tree.nodes.new("ShaderNodeTexImage")
    t.image = img
    m.node_tree.nodes.active = t
    o.data.materials.clear()
    o.data.materials.append(m)
    return img


def bake(low, high, kind, glossy, res):
    img = target(low, res)
    uvs = low.data.uv_layers
    uvs.active = uvs[1 if kind != "atlas" else 0]
    b = scene.render.bake
    b.use_selected_to_active = high is not None
    b.cage_extrusion, b.max_ray_distance, b.margin = 0.03, 0.12, 8
    b.use_pass_direct = b.use_pass_indirect = True
    b.use_pass_color = kind == "atlas"
    b.use_pass_diffuse = b.use_pass_emit = True
    b.use_pass_glossy, b.use_pass_transmission = glossy, False
    b.view_from = "ACTIVE_CAMERA" if glossy else "ABOVE_SURFACE"
    bpy.ops.object.select_all(action="DESELECT")
    for o in (high, low):
        if o:
            o.hide_set(False)
            o.select_set(True)
    bpy.context.view_layer.objects.active = low
    bpy.ops.object.bake(type="COMBINED" if kind == "atlas" else "DIFFUSE")
    px = np.empty(res * res * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(-1, 4)[:, :3]


def matte(o):
    """As build_room.py's bake_albedo leaves a split piece before its light is baked."""
    for m in o.data.materials:
        for node in m.node_tree.nodes if m and m.node_tree else ():
            if node.type == "BSDF_PRINCIPLED":
                for key in ("Metallic", "Transmission Weight"):
                    for link in list(node.inputs[key].links):
                        m.node_tree.links.remove(link)
                    node.inputs[key].default_value = 0.0


print(f"[lights] ready in {time.time() - t0:.0f}s", flush=True)
only = set(filter(None, args.only.split(",")))
order = {"atlas": 0, "split": 1, "lit": 2}
for name in sorted(served, key=lambda k: (order[source[k][1]], k)):
    part = name.removeprefix("room_")
    if only and part not in only:
        continue
    high, kind = source[name]
    if kind == "split":
        matte(high)
    t1, share = time.time(), {}
    for which in SETS:
        if which.startswith("candle") and part not in CANDLELIT:
            continue
        light_only(which)
        px = bake(served[name], high, kind, kind == "atlas" and part != "shell", args.res)
        px.astype(np.float32).tofile(os.path.join(out, f"{part}-{which}.f32"))
        share[which] = float(px.mean())
    print(f"[lights] {part} {kind} {time.time() - t1:.0f}s", {k: round(v, 4) for k, v in share.items()}, flush=True)

# what reaches the books: a sheet of paper across the bookcase's front, one linear RGB a set
if not only or "books" in only:
    me = bpy.data.meshes.new("books")
    me.from_pydata([(-1.7, -0.5, 0.2), (1.7, -0.5, 0.2), (1.7, -0.5, 4.4), (-1.7, -0.5, 4.4)], [], [(0, 1, 2, 3)])
    me.uv_layers.new(name="a")
    me.uv_layers.new(name="b")
    for layer in me.uv_layers:
        for i, uv in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
            layer.data[i].uv = uv
    paper = bpy.data.objects.new("books", me)
    scene.collection.objects.link(paper)
    books = {}
    for which in SETS:
        light_only(which)
        books[which] = [round(float(v), 4) for v in bake(paper, None, "lit", False, 64).mean(0)]
    with open(os.path.join(out, "books.json"), "w", encoding="utf8", newline="\n") as f:
        json.dump(books, f)
    print("[lights] books", books, flush=True)
print(f"[lights] done in {time.time() - t0:.0f}s", flush=True)
