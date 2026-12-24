"""Build the scriptorium once and save it, ready for its groups to bake (STACKS-39).

  blender -b --factory-startup --python-exit-code 1 -P packages/site/rooms/scriptorium/save_room.py -- --out <folder>

Writes <folder>/room.blend, which bake_group.py opens, and <folder>/slots.json, the places of the
live things. Run by bake_room.py. Building takes a few minutes, most of it cloth, and every group
bakes from the one file, so they all see the same folds.
"""
import argparse
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import room  # noqa: E402
from groups import GROUPS, THIN, TILE  # noqa: E402
from kit import OBJ, U, modify  # noqa: E402
from layout import SLOTS, spot  # noqa: E402
from shapes import FLAMES  # noqa: E402

# the faces of the shell that look out of the room, by centre and normal: no one stands there
OUTWARD = {
    "floor": lambda c, n: n.z < -0.5, "fill_floor": lambda c, n: n.z < -0.5, "front_wall": lambda c, n: n.y < 0.5,
    "back_wall": lambda c, n: c.y > 0.45 or n.z > 0.9 and c.z > 3.8, "right_wall": lambda c, n: n.x > -0.5, "left_wall": lambda c, n: n.x < 0.5,
}


def in_metres(o):
    """The scans come in millimetres, centimetres and metres. One unit for all, or the sheet is shared
    out by the file's unit and not by size."""
    if o.data.users > 1:
        o.data = o.data.copy()
    turned = o.matrix_world.determinant() < 0
    if max(abs(v - 1) for v in o.matrix_world.to_scale()) < 1e-3 and not turned:
        return  # its own axes stay: the materials are laid out in them
    o.data.transform(o.matrix_world)
    if turned:
        o.data.flip_normals()
    o.matrix_world = Matrix.Identity(4)


def edit(o, change):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    change(bm)
    bm.to_mesh(o.data)
    bm.free()


def drop_outward(o, outward):
    turn = o.matrix_world.to_3x3()
    edit(o, lambda bm: bmesh.ops.delete(bm, geom=[f for f in bm.faces if outward(o.matrix_world @ f.calc_center_median(), turn @ f.normal)], context="FACES"))


def cut(o, step):
    def slices(bm):
        for i in range(3):
            along = [v.co[i] for v in bm.verts]
            lo, hi = min(along), max(along)
            n = Vector([float(i == j) for j in range(3)])
            for k in range(math.ceil(lo / step), math.floor(hi / step) + 1):
                if lo + 1e-3 < k * step < hi - 1e-3:
                    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * (k * step), plane_no=n, dist=1e-5)
    edit(o, slices)


def put_out(o):
    """Take a candle's flame off it and return where it burned: its foot, and its height. The page draws
    a moving one there. The light it gave is a lamp of its own, and stays."""
    flames = {i for i, m in enumerate(o.data.materials) if m.name.startswith("flame")}
    found = []

    def cut_off(bm):
        faces = [f for f in bm.faces if f.material_index in flames]
        found.extend(o.matrix_world @ v.co for v in {v for f in faces for v in f.verts})
        bmesh.ops.delete(bm, geom=faces, context="FACES")
    if flames:
        edit(o, cut_off)
    if not found:
        return None
    low, high = min(v.z for v in found), max(v.z for v in found)
    return (sum(v.x for v in found) / len(found), sum(v.y for v in found) / len(found), low), high - low


p = argparse.ArgumentParser()
p.add_argument("--out", required=True)
args = p.parse_args(sys.argv[sys.argv.index("--") + 1:])

room.build()
grouped = [n for names in GROUPS.values() for n in names]
if sorted(grouped) != sorted(OBJ):
    sys.exit(f"[room] groups.py and the room disagree: {sorted(set(grouped) ^ set(OBJ))}")
burning = [f for f in map(put_out, (OBJ[n] for n in sorted(OBJ))) if f]
if len(burning) != len(FLAMES):
    sys.exit(f"[room] {len(FLAMES)} candles give light and {len(burning)} had a flame to take off")
for i, (foot, tall) in enumerate(burning):
    spot(f"flame_{i}", foot, 0, flame_h=round(tall / U, 4), seed=i)
for name, ratio in THIN.items():
    modify(OBJ[name], "thin", "DECIMATE", ratio=ratio)
for o in OBJ.values():
    in_metres(o)
bpy.context.view_layer.update()
for name, outward in OUTWARD.items():
    drop_outward(OBJ[name], outward)
for name, step in TILE.items():
    cut(OBJ[name], step)
for name, o in OBJ.items():
    o.name = name
    if o.name != name:
        sys.exit(f"[room] two pieces are called {name}")

out = os.path.abspath(args.out)
os.makedirs(out, exist_ok=True)
with open(os.path.join(out, "slots.json"), "w", encoding="utf8", newline="\n") as f:
    json.dump(SLOTS, f, indent=2)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, "room.blend"), compress=True)
