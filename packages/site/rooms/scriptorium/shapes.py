"""The room's own drawn shapes, read out of `drawn.glb` (STACKS-39).

The file is a plain glTF binary, and it is read here and not by Blender's importer because the bake
needs what an importer drops: each shape's own axes, which its materials are laid out in, and which
triangles made one face of the drawing, so that a stone gets one tint and one patch of photograph.

- A node's `matrix` takes its mesh's 16-bit positions to metres, z up. The root node over them turns
  that to glTF's y up for other viewers and is ignored here.
- `extras.object` is the shape's own matrix, column by column.
- A material's name is `<kind>_<colour>`, as `kit.mat` takes them.
- A primitive's `extras.faces` counts the triangles of each drawn face, in order.
"""
import json
import math
import os
import random
import struct

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

from kit import HERE, OBJ, link, mat

FLAMES = {}  # candle name: the middle of its flame
_TYPES = {5123: np.uint16, 5125: np.uint32}


def _matrix(columns):
    return np.array(columns, float).reshape(4, 4).T


def load(path=os.path.join(HERE, "drawn.glb")):
    with open(path, "rb") as f:
        data = f.read()
    length = struct.unpack_from("<I", data, 12)[0]
    doc, blob = json.loads(data[20:20 + length]), data[28 + length:]

    def read(index, width):
        a = doc["accessors"][index]
        view = doc["bufferViews"][a["bufferView"]]
        kind = np.dtype(_TYPES[a["componentType"]])
        step = view.get("byteStride", kind.itemsize * width) // kind.itemsize
        flat = np.frombuffer(blob, kind, a["count"] * step, view["byteOffset"])
        return flat.reshape(-1, step)[:, :width]

    for node in doc["nodes"]:
        if "mesh" in node:
            _shape(node, doc["meshes"][node["mesh"]], [m["name"] for m in doc["materials"]], read)


def _shape(node, mesh, names, read):
    name = node["name"]
    rng = random.Random(name)
    own = _matrix(node["extras"]["object"])
    place = np.linalg.inv(own) @ _matrix(node["matrix"])
    points, tris, slots, tint, shift, flame = [], [], [], [], [], []
    count = 0
    for i, prim in enumerate(mesh["primitives"]):
        p = read(prim["attributes"]["POSITION"], 3) @ place[:3, :3].T + place[:3, 3]
        t = read(prim["indices"], 1).reshape(-1, 3).astype(np.int64)
        faces = prim["extras"]["faces"]
        kind = names[prim["material"]].split("_")[0]
        assert sum(faces) == len(t), f"{name}: the drawn faces do not cover its triangles"
        points.append(p)
        tris.append(t + count)
        count += len(p)
        slots.append(np.full(len(t), i, np.int32))
        tint.append(np.repeat([rng.uniform(0.74, 1.14) if kind in ("stone", "slab") else 1.0 for _ in faces], faces))
        shift.append(np.repeat([[rng.uniform(0, 9) for _ in range(3)] for _ in faces], faces, axis=0))
        if kind == "flame":
            flame.append(p)
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.concatenate(points).tolist(), [], np.concatenate(tris).tolist())
    me.polygons.foreach_set("material_index", np.concatenate(slots))
    me.attributes.new("tint", "FLOAT", "FACE").data.foreach_set("value", np.concatenate(tint).astype(np.float32))
    me.attributes.new("shift", "FLOAT_VECTOR", "FACE").data.foreach_set("vector", np.concatenate(shift).astype(np.float32).ravel())
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.00005)
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(32))
    o = link(name, me, *(mat(*names[prim["material"]].split("_")) for prim in mesh["primitives"]))
    o.matrix_world = Matrix(own.tolist())
    OBJ[name] = o
    if flame:
        FLAMES[name] = o.matrix_world @ Vector(np.concatenate(flame).mean(0).tolist())
