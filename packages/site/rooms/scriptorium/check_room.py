"""Look for faults in the scriptorium's models before a long bake (STACKS-41).

  blender -b --factory-startup --python-exit-code 1 -P packages/site/rooms/scriptorium/check_room.py -- \
      --room <folder>/room.blend --out <folder>

It draws only what the page will: the pieces in `groups.GROUPS`, each face from its front alone, after
the page's cut of the walls. It fails when

- one of the six views shows the magenta behind the room, which is a hole;
- the back of a face is the first thing met from somewhere inside the room. The page doesn't draw a
  back, so the visitor would look through it at whatever lies behind, which baked black;
- a line to the desk, from eight places outside and above the room, meets the front of a wall, the
  vault or a rib;
- a piece stands inside a live bookcase by more than 4 mm, or runs through it: the main one at every
  height from four rows to seven, and the abandoned one at its two. The tapestries and the vault are
  pieces like any other;
- a bookcase's own shadow box is among the pieces.
"""
import argparse
import json
import math
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

from groups import GROUPS, NODES  # noqa: E402

U = 0.3215  # metres in one unit of the site, as in kit.py, which would empty the scene
# Where each picture stands, what it looks at, and its height of view in degrees. P1 is the start view,
# which the saved camera holds; P2 shows the main bookcase, P3 the abandoned one and the cabinet, P4 the
# window and the column, P5 the front wall, P6 the vault.
VIEWS = {
    "P1": None, "P2": ((0.0, -3.9, 1.35), (0.0, 0.0, 1.05), 47),
    "P3": ((-0.75, -3.3, 1.35), (-3.3, -2.5, 0.85), 60), "P4": ((-0.35, -3.0, 1.45), (-2.2, 0.1, 1.45), 60),
    "P5": ((0.35, -2.4, 1.6), (0.1, -6.6, 1.1), 60), "P6": ((-0.4, -3.4, 0.5), (-0.4, -3.2, 4.0), 75),
}
CUT = re.compile("room_(shell|walls|ceiling|wallpaper|floor$)")  # the page's `CUTAWAY_NAMES`; of this room, only the walls
RAYS = 3000  # looks from each place in `backs`
PLACES = 150  # of the grid's 270 in `backs`; a room turned inside out would lose them all as shut-in ones
SLITS = 10  # looks that may slip into one 25 cm spot, through a scan's cracks or the joints of the ribs
SHELL = ("left_wall", "right_wall", "front_wall", "back_wall", "floor", "fill_floor", "vault_ceiling", "vault_ribs")
ROOF = [n for n in SHELL if "floor" not in n]

p = argparse.ArgumentParser()
p.add_argument("--room", required=True)
p.add_argument("--out", required=True)
args = p.parse_args(sys.argv[sys.argv.index("--") + 1:])
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(args.room))
scene, faults = bpy.context.scene, []
with open(os.path.join(os.path.dirname(os.path.abspath(args.room)), "slots.json"), encoding="utf8") as f:
    slots = json.load(f)
pieces = [n for names in GROUPS.values() for n in names]


def tree(o, to=Matrix.Identity(4)):
    me, to = o.data, to @ o.matrix_world
    return BVHTree.FromPolygons([to @ v.co for v in me.vertices], [tuple(q.vertices) for q in me.polygons])


def as_the_page_cuts():
    """Take off what `stripOuterFaces` (packages/site/src/shelf/room-cutaway.ts) will: on the groups it
    knows by name, each face that points away from the room's middle on its own axis."""
    v = np.array([bpy.data.objects[n].matrix_world @ Vector(c) for n in SHELL for c in bpy.data.objects[n].bound_box])
    middle = Vector((v.min(0) + v.max(0)) / 2)
    for n in (n for group, node in NODES.items() if CUT.match(node) for n in GROUPS[group]):
        o = bpy.data.objects[n]
        turn = o.matrix_world.to_3x3().inverted().transposed()
        bm = bmesh.new()
        bm.from_mesh(o.data)
        gone = []
        for f in bm.faces:
            way, at = (turn @ f.normal).normalized(), o.matrix_world @ f.calc_center_median() - middle
            if (way.z * at.z if abs(way.z) > 0.5 else way.x * at.x + way.y * at.y) > 0:
                gone.append(f)
        bmesh.ops.delete(bm, geom=gone, context="FACES")
        bm.to_mesh(o.data)
        bm.free()


def outside():
    """Eight places round the room, 15 units outside its box and 12 up, looking at the desk's top."""
    v = [bpy.data.objects[n].matrix_world @ Vector(c) for n in SHELL for c in bpy.data.objects[n].bound_box]
    x0, x1, y0, y1 = min(q.x for q in v), max(q.x for q in v), min(q.y for q in v), max(q.y for q in v)
    desk = bpy.data.objects["desk"]
    top = max((desk.matrix_world @ Vector(c)).z for c in desk.bound_box)
    trees, far = {n: tree(bpy.data.objects[n]) for n in ROOF}, 15 * U
    for i, x in enumerate((x0 - far, (x0 + x1) / 2, x1 + far)):
        for j, y in enumerate((y0 - far, (y0 + y1) / 2, y1 + far)):
            if i == j == 1:
                continue
            eye, aim = Vector((x, y, 12 * U)), Vector((1.40, -2.50, top + 0.01))
            way, long = (aim - eye).normalized(), (aim - eye).length
            for name, t in trees.items():
                at = eye
                while (hit := t.ray_cast(at, way))[0] is not None and (hit[0] - eye).length < long:
                    if hit[1].dot(way) < 0:
                        faults.append(f"from ({x:.1f}, {y:.1f}) the desk is behind {name}, at {tuple(round(q, 2) for q in hit[0])}")
                        break
                    at = hit[0] + way * 1e-3


def backs():
    """Every piece's faces as seen from standing and floating places all over the room."""
    from_piece, corners, faces = [], [], []
    for n in pieces:
        o, first = bpy.data.objects[n], len(corners)
        corners += [o.matrix_world @ v.co for v in o.data.vertices]
        faces += [tuple(first + i for i in q.vertices) for q in o.data.polygons]
        from_piece += [n] * len(o.data.polygons)
    whole = BVHTree.FromPolygons(corners, faces)
    turn = math.pi * (3 - math.sqrt(5))
    ways = [Vector((math.cos(turn * i) * math.sqrt(1 - z * z), math.sin(turn * i) * math.sqrt(1 - z * z), z))
            for i in range(RAYS) for z in (1 - (2 * i + 1) / RAYS,)]
    seen, places = {}, 0
    for x in np.arange(-2.9, 2.4, 0.65):
        for y in np.arange(-6.2, 0, 0.65):
            for z in (0.7, 1.5, 2.3):
                eye = Vector((x, y, z))
                if whole.find_nearest(eye, 0.2)[0] is not None:
                    continue  # inside a thing, or against it
                hits = [h for w in ways if (h := whole.ray_cast(eye, w))[0] is not None and (h[1].dot(w) > 0.02)]
                if len(hits) > RAYS / 4:
                    continue  # shut inside a cabinet
                places += 1
                for at, _, face, _ in hits:
                    seen.setdefault(from_piece[face], []).append((at, eye))
    print(f"[check] looked round from {places} places")
    if places < PLACES:
        faults.append(f"only {places} places to look round from: too much of the room shows its back, or is in the way")
    for n, met in seen.items():
        spots = {}
        for at, eye in met:
            spots.setdefault(tuple(round(q * 4) for q in at), []).append((at, eye))
        most = max(spots.values(), key=len)
        if len(most) > SLITS:
            at, eye = most[0]
            faults.append(f"{n} shows its back {len(met)} times, {len(most)} of them round {tuple(round(q, 2) for q in at)}, as from {tuple(round(q, 2) for q in eye)}")


def bookcases():
    """What stands where the page will draw a bookcase."""
    for name, rows in (("slot_bookcase", 7), ("slot_abandoned", 2)):
        x, z, y = slots[name]["position"]
        q = slots[name]["rotation"]
        place = Matrix.Translation(Vector((x, -y, z)) * U) @ Matrix.Rotation(2 * math.atan2(q[1], q[3]), 4, "Z")
        half, deep, tall = 3.58 * U / 2 - 0.004, 0.72 * U / 2 - 0.004, rows * 1.12 * U - 0.004
        box = BVHTree.FromPolygons([(i * half, j * deep, k) for i in (-1, 1) for j in (-1, 1) for k in (0.004, tall)],
                                   [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
        for n in pieces:
            o = bpy.data.objects[n]
            v = np.empty(len(o.data.vertices) * 3, np.float32)
            o.data.vertices.foreach_get("co", v)
            m = np.array(place.inverted() @ o.matrix_world)
            v = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
            inside = (abs(v[:, 0]) < half) & (abs(v[:, 1]) < deep) & (v[:, 2] > 0.004) & (v[:, 2] < tall)
            through = tree(o, place.inverted()).overlap(box)
            if through and not inside.any():
                faults.append(f"{n} runs through {name}, with {len({a for a, _ in through})} faces")
            if inside.any():
                faults.append(f"{n} stands inside {name}, {int(inside.sum())} points, the lowest {v[inside, 2].min():.2f} m up")


def holes():
    """Each view with every front face one flat grey and nothing but magenta behind."""
    flat = bpy.data.materials.new("front only")
    flat.use_nodes = True
    t = flat.node_tree
    t.nodes.clear()
    out, mix, grey, clear, face = (t.nodes.new("ShaderNode" + k) for k in ("OutputMaterial", "MixShader", "Emission", "BsdfTransparent", "NewGeometry"))
    grey.inputs["Color"].default_value = (0.2, 0.2, 0.2, 1)
    t.links.new(face.outputs["Backfacing"], mix.inputs[0])
    t.links.new(grey.outputs[0], mix.inputs[1])
    t.links.new(clear.outputs[0], mix.inputs[2])
    t.links.new(mix.outputs[0], out.inputs[0])
    for o in list(bpy.data.objects):
        if o.name in pieces:
            o.data.materials.clear()
            o.data.materials.append(flat)
        elif o.type != "CAMERA":
            bpy.data.objects.remove(o)
    world = scene.world.node_tree.nodes["Background"]
    world.inputs[0].default_value, world.inputs[1].default_value = (1, 0, 1, 1), 1
    scene.cycles.samples, scene.cycles.use_denoising, scene.cycles.transparent_max_bounces = 16, False, 64
    scene.view_settings.view_transform, scene.view_settings.look = "Raw", "None"
    scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
    scene.render.image_settings.file_format = "PNG"
    for name, view in VIEWS.items():
        if view:
            cam, (at, target, angle) = scene.camera, view
            cam.data.sensor_fit, cam.data.angle = "VERTICAL", math.radians(angle)
            cam.location, cam.rotation_euler = at, (Vector(at) - Vector(target)).to_track_quat("Z", "Y").to_euler()
        scene.render.filepath = os.path.join(os.path.abspath(args.out), f"holes-{name}.png")
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(scene.render.filepath)
        v = np.empty(1920 * 1080 * 4, np.float32)
        img.pixels.foreach_get(v)
        v = v.reshape(1080, 1920, 4)
        hole = v[..., 0] > v[..., 1] + 0.05
        if hole.any():
            row, col = np.argwhere(hole)[0]
            faults.append(f"{name}: {int(hole.sum())} pixels of the view show a hole, one at {col}, {1079 - row}")


os.makedirs(args.out, exist_ok=True)
for name in NODES:
    if name not in GROUPS:
        faults.append(f"NODES names a group that is not there: {name}")
faults += [f"{n} would bake" for n in pieces if n.startswith("shadow_")]
bookcases()
as_the_page_cuts()
outside()
backs()
holes()
print(f"[check] {len(pieces)} pieces, {sum(len(q.vertices) - 2 for n in pieces for q in bpy.data.objects[n].data.polygons)} triangles, "
      f"{sum(n.startswith('flame_') for n in slots)} flames")
for f in faults:
    print("[check] " + f)
sys.exit(f"[check] {len(faults)} faults" if faults else 0)
