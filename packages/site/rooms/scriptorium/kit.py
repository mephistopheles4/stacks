"""The scriptorium's workbench: a fresh Cycles scene, the materials, and the mesh helpers the other
modules build with (STACKS-39).

Metres, z up, the main bookcase's back foot at the origin and the room running toward -y. `OBJ` holds
every piece that is baked, under the name its texture group knows it by (`groups.GROUPS`). A piece left
out of it only casts its shadow, and nothing warns.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import card

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "shared"))
os.environ["STACKS_ROOM"] = "scriptorium"  # before room_paths, which reads it once
from room_paths import INPUTS  # noqa: E402

POLYHAVEN = os.path.join(INPUTS, "polyhaven")
MUSEUM = os.path.join(INPUTS, "cma")
SKETCHFAB = os.path.join(INPUTS, "sketchfab")
MET = os.path.join(INPUTS, "met")
U = 0.3215  # metres in one unit of the site
LUMA = (0.2126, 0.7152, 0.0722)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
card.use(scene)
scene.cycles.max_bounces = 8
scene.cycles.sample_clamp_indirect = 6

OBJ = {}


# ── pictures ───────────────────────────────────────────────────────────────
def _linear(v):
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def lin(hexc):
    h = hexc.lstrip("#")
    return tuple(float(v) for v in _linear(np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])))


def photo(path):
    return bpy.data.images.load(path, check_existing=True)


def crop(path, left, top, width, height):
    """A piece of a photograph as an image of its own, counted in pixels from the top left."""
    name = f"{os.path.basename(os.path.dirname(path))}_{left}_{top}"
    if name in bpy.data.images:
        return bpy.data.images[name]
    src = photo(path)
    w, h = src.size
    px = np.empty(w * h * 4, np.float32)
    src.pixels.foreach_get(px)
    img = bpy.data.images.new(name, width, height)
    low = h - top - height
    img.pixels.foreach_set(px.reshape(h, w, 4)[low:low + height, left:left + width].ravel())
    img.pack()  # a copy of an unsaved picture is blank, and `mean` takes one
    return img


_MEAN = {}


def mean(img):
    """The average colour of a picture, in linear light."""
    if img.name not in _MEAN:
        k = img.copy()
        k.scale(32, 32)
        px = np.empty(32 * 32 * 4, np.float32)
        k.pixels.foreach_get(px)
        bpy.data.images.remove(k)
        _MEAN[img.name] = tuple(float(v) for v in _linear(px.reshape(-1, 4)[:, :3]).mean(0))
    return _MEAN[img.name]


def luminance(c):
    return sum(k * v for k, v in zip(LUMA, c))


def toward(img, want, keep):
    """What to multiply a photo by so its average lands on `want`, keeping some of its own hue."""
    m = mean(img)
    k = luminance(want) / luminance(m)
    return tuple(keep * k + (1 - keep) * w / a for w, a in zip(want, m))


# ── materials ──────────────────────────────────────────────────────────────
class N:
    """A small node builder round one Principled material, in object coordinates."""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.p = self.t.nodes["Principled BSDF"]
        self.co = self.t.nodes.new("ShaderNodeTexCoord").outputs["Object"]

    def n(self, kind, inputs=None, **props):
        x = self.t.nodes.new("ShaderNode" + kind)
        for k, v in props.items():
            setattr(x, k, v)
        for k, v in (inputs or {}).items():
            if isinstance(v, bpy.types.NodeSocket):
                self.t.links.new(v, x.inputs[k])
            else:
                x.inputs[k].default_value = v
        return x

    def set(self, **values):
        for k, v in values.items():
            self.p.inputs[k.replace("_", " ")].default_value = v

    def link(self, out, key):
        self.t.links.new(out, self.p.inputs[key])

    def moved(self, vec, **at):
        return self.n("Mapping", {"Vector": vec, **at}).outputs[0]

    def noise(self, scale, detail=4, rough=0.55):
        return self.n("TexNoise", {"Vector": self.co, "Scale": scale, "Detail": detail, "Roughness": rough}).outputs["Fac"]

    def ramp(self, fac, a, b):
        return self.n("MapRange", {"Value": fac, "From Min": a[0], "From Max": b[0], "To Min": a[1], "To Max": b[1]}).outputs[0]

    def mul(self, col, *facs):
        """A colour times scalars."""
        for fac in facs:
            x = self.n("VectorMath", {0: col}, operation="SCALE")
            self.t.links.new(fac, x.inputs["Scale"])
            col = x.outputs[0]
        return col

    def times(self, a, b):
        """A colour times a colour."""
        return self.n("VectorMath", {0: a, 1: b}, operation="MULTIPLY").outputs[0]

    def math(self, op, a, b):
        return self.n("Math", {0: a, 1: b}, operation=op).outputs[0]

    def add(self, first, *rest):
        for r in rest:
            first = self.math("ADD", first, r)
        return first

    def scale(self, a, k):
        return self.math("MULTIPLY", a, k)

    def grey(self, col):
        return self.n("RGBToBW", {"Color": col}).outputs[0]

    def mix(self, fac, a, b):
        x = self.n("Mix", {"Factor": fac}, data_type="RGBA")
        for key, v in (("A", a), ("B", b)):
            s = next(i for i in x.inputs if i.name == key and i.type == "RGBA")
            if isinstance(v, bpy.types.NodeSocket):
                self.t.links.new(v, s)
            else:
                s.default_value = (*v, 1)
        return next(o for o in x.outputs if o.type == "RGBA")

    def solid(self, vec, img, blend, extension="REPEAT"):
        """A picture projected from three sides."""
        return self.n("TexImage", {"Vector": vec}, image=img, projection="BOX", projection_blend=blend, extension=extension).outputs["Color"]

    def laid(self, img):
        """A picture on the mesh's own `photo` layout."""
        return self.n("TexImage", {"Vector": self.n("UVMap", uv_map="photo").outputs[0]}, image=img).outputs["Color"]

    def grime(self, dist, low=0.35, hi=0.95):
        """Darker where surfaces meet."""
        ao = self.n("AmbientOcclusion", {"Distance": dist}, samples=8, only_local=False).outputs["AO"]
        return self.ramp(ao, (low, 0.25), (hi, 1.0))

    def wear(self, radius):
        """0 on a flat face, up to 1 on an outer edge."""
        flat = self.n("NewGeometry").outputs["Normal"]
        bent = self.n("Bevel", {"Radius": radius}, samples=8).outputs[0]
        d = self.n("VectorMath", {0: bent, 1: flat}, operation="DOT_PRODUCT").outputs["Value"]
        return self.math("MULTIPLY", self.ramp(d, (1.0, 0.0), (0.9, 1.0)), self.ramp(self.noise(35, 5, 0.7), (0.4, 0.0), (0.6, 1.0)))

    def bump(self, height, dist, strength=1.0):
        self.link(self.n("Bump", {"Height": height, "Distance": dist, "Strength": strength}).outputs[0], "Normal")


def _wood(b, c, lying):
    v = b.moved(b.co, Rotation=(0, math.pi / 2, 0) if lying else (0, 0, 0), Scale=(1.5, 1.5, 1.5))
    src = os.path.join(POLYHAVEN, "wood_table_worn")
    d, rough, height = (b.solid(v, photo(os.path.join(src, f)), 0.1) for f in ("Diffuse.jpg", "Rough.jpg", "Displacement.jpg"))
    k = b.times(d, toward(photo(os.path.join(src, "Diffuse.jpg")), (c[0] * 0.85, c[1] * 0.64, c[2] * 0.53), 0.45))
    k = b.mul(k, b.ramp(b.noise(1.7, 6, 0.7), (0.3, 0.6), (0.7, 1.3)), b.grime(0.035))
    worn = tuple(min(1, x * 2.4 + 0.03) for x in (c[0], c[1] * 0.78, c[2] * 0.6))
    b.link(b.mix(b.scale(b.wear(0.005), 0.8), k, worn), "Base Color")
    b.link(b.ramp(b.grey(rough), (0.1, 0.28), (0.6, 0.6)), "Roughness")
    b.set(Coat_Weight=0.15, Coat_Roughness=0.3)
    b.bump(b.add(b.grey(height), b.scale(b.grey(d), 2.0)), 0.0025, 0.9)


def _wall(b):
    """A photograph of a real block wall, joints and all: 2 m to the tile."""
    v = b.moved(b.co, Scale=(0.5, 0.5, 0.5), Location=(0.13, 0.13, 0.02))
    img = photo(os.path.join(POLYHAVEN, "medieval_blocks_03", "Diffuse.jpg"))
    d = b.solid(v, img, 0.05)
    h = b.grey(b.solid(v, photo(os.path.join(POLYHAVEN, "medieval_blocks_03", "Displacement.jpg")), 0.05))
    k = b.times(d, toward(img, (0.46, 0.385, 0.285), 0.55))
    b.link(b.mul(k, b.grime(0.12, 0.3, 0.9), b.ramp(b.noise(0.8, 7, 0.7), (0.42, 1.1), (0.68, 0.7)), b.ramp(h, (0.25, 0.35), (0.5, 1.0))), "Base Color")
    b.set(Roughness=0.9)
    b.bump(b.add(h, b.scale(b.grey(d), 1.2)), 0.045)


def _stone(b, paving):
    """One clean block out of a photograph, mirrored, and started afresh on every drawn face."""
    if paving:
        img, size, want, rough = crop(os.path.join(POLYHAVEN, "stone_tile_wall", "Diffuse.jpg"), 215, 215, 389, 184), (1.3, 2.7, 2.7), (0.30, 0.262, 0.21), 0.62
    else:
        img, size, want, rough = crop(os.path.join(POLYHAVEN, "medieval_blocks_03", "Diffuse.jpg"), 2717, 1720, 717, 717), (2.7, 2.7, 2.7), (0.44, 0.375, 0.285), 0.9
    start = b.n("Attribute", attribute_name="shift").outputs["Vector"]
    d = b.solid(b.moved(b.n("VectorMath", {0: b.co, 1: start}, operation="ADD").outputs[0], Scale=size), img, 0.25, "MIRROR")
    mid, fine = b.noise(7, 8, 0.65), b.noise(60, 6, 0.7)
    k = b.mul(b.times(d, toward(img, want, 0.5)), b.n("Attribute", attribute_name="tint").outputs["Fac"], b.grime(0.09, 0.3, 0.9),
              b.ramp(b.noise(0.9, 7, 0.7), (0.42, 1.08), (0.68, 0.6)), b.ramp(mid, (0.3, 0.8), (0.7, 1.15)))
    b.link(b.mix(b.scale(b.wear(0.012), 0.4), k, (0.42, 0.36, 0.27)), "Base Color")
    b.set(Roughness=rough)
    b.bump(b.add(b.scale(b.grey(d), 3.0), b.scale(mid, 1.6), b.scale(fine, 0.4)), 0.010, 0.9)


def _brass(b):
    n = b.noise(22, 6)
    b.link(b.mul(b.mix(b.ramp(n, (0.35, 0.0), (0.7, 1.0)), (0.62, 0.40, 0.14), (0.30, 0.17, 0.06)), b.grime(0.02, 0.3, 0.9)), "Base Color")
    b.link(b.ramp(n, (0.3, 0.2), (0.75, 0.48)), "Roughness")
    b.set(Metallic=1.0)


def _paper(b, c, edges):
    n1, n2 = b.noise(5, 6), b.noise(90, 5, 0.7)
    aged = b.mix(b.ramp(n1, (0.38, 0.0), (0.68, 1.0)), c, (c[0] * 0.62, c[1] * 0.46, c[2] * 0.28))
    b.link(b.mul(aged, b.ramp(n2, (0.3, 0.86), (0.7, 1.08)), b.grime(0.03, 0.2, 0.85)), "Base Color")
    b.set(Roughness=0.85)
    if edges:  # the edges of a block of leaves
        b.bump(b.n("TexWave", {"Vector": b.co, "Scale": 160.0, "Distortion": 1.5}, bands_direction="Z").outputs["Fac"], 0.0008, 0.8)
    else:
        b.bump(b.add(b.scale(n1, 4.0), n2), 0.0012, 0.6)


def _leather(b, c):
    img = photo(os.path.join(POLYHAVEN, "brown_leather", "Diffuse.jpg"))
    g = b.scale(b.grey(b.solid(b.moved(b.co, Scale=(3.0, 3.0, 3.0)), img, 0.2)), 1.05 / luminance(mean(img)))
    n = b.noise(12, 6)
    k = b.mul(b.mix(b.ramp(n, (0.35, 0.0), (0.7, 1.0)), c, tuple(x * 0.35 for x in c)), g, b.grime(0.02))
    b.link(b.mix(b.scale(b.wear(0.003), 0.7), k, (0.42, 0.27, 0.15)), "Base Color")
    b.link(b.ramp(n, (0.3, 0.38), (0.7, 0.62)), "Roughness")
    b.bump(b.add(g, b.scale(b.noise(300, 3), 0.5)), 0.0009, 0.8)


def _cloth(b, c):
    thread = b.noise(420, 2)
    dye = b.n("RGB")
    dye.outputs[0].default_value = (*(x * 1.15 for x in c), 1)
    b.link(b.mul(dye.outputs[0], b.ramp(b.noise(3.5, 5), (0.3, 0.68), (0.7, 1.15)), b.ramp(thread, (0.3, 0.6), (0.7, 1.35)), b.grime(0.02, 0.2, 0.9)), "Base Color")
    b.set(Roughness=1.0, Sheen_Weight=0.35)
    b.bump(thread, 0.002, 0.9)


def _wax(b, c):
    b.set(Base_Color=(*c, 1), Roughness=0.45, Subsurface_Weight=0.6, Subsurface_Radius=(0.03, 0.014, 0.006), Emission_Color=(1.0, 0.42, 0.12, 1))
    up = b.n("SeparateXYZ", {"Vector": b.n("TexCoord").outputs["Generated"]}).outputs["Z"]
    b.link(b.ramp(up, (0.35, 0.0), (0.9, 1.3)), "Emission Strength")


def _window(b):
    """The museum's stained panel, laid out over the window's two lights and the round one above."""
    s = b.n("SeparateXYZ", {"Vector": b.co}).outputs
    x, z = s["X"], s["Z"]
    lx = b.add(b.math("DIVIDE", b.math("SUBTRACT", b.math("ABSOLUTE", x, 0), 0.202), 0.385), 0.5)
    t = b.math("DIVIDE", b.math("SUBTRACT", 1.255, z), 0.66)
    t = b.add(b.math("MINIMUM", t, 0.514), b.math("MODULO", b.math("MAXIMUM", b.math("SUBTRACT", t, 0.514), 0.0), 0.311))
    above = b.math("GREATER_THAN", z, 1.3)
    rx = b.add(b.math("DIVIDE", x, 0.85), 0.5)
    rt = b.math("SUBTRACT", 0.514, b.math("DIVIDE", b.math("SUBTRACT", z, 1.5), 1.5))

    def pick(low, high):
        return b.add(b.math("MULTIPLY", low, b.math("SUBTRACT", 1.0, above)), b.math("MULTIPLY", high, above))

    at = b.n("CombineXYZ", {"X": b.add(b.scale(pick(lx, rx), 0.94), 0.03), "Y": b.math("SUBTRACT", 0.983, b.scale(pick(t, rt), 0.973))}).outputs[0]
    glass = b.n("TexImage", {"Vector": at}, image=photo(os.path.join(MUSEUM, "1977.89.jpg"))).outputs["Color"]
    b.link(b.n("HueSaturation", {"Color": glass, "Saturation": 1.35}).outputs[0], "Emission Color")
    b.set(Emission_Strength=3.2, Base_Color=(0.02, 0.02, 0.02, 1))


def _pewter(b):
    b.link(b.mul(b.mix(b.noise(30), (0.10, 0.09, 0.085), (0.24, 0.22, 0.2)), b.grime(0.015)), "Base Color")
    b.set(Metallic=0.9, Roughness=0.42)


def _clay(b, c):
    n = b.noise(8, 7)
    b.link(b.mul(b.mix(n, tuple(x * 0.5 for x in c), tuple(x * 1.2 for x in c)), b.grime(0.05)), "Base Color")
    b.set(Roughness=0.6)
    b.bump(n, 0.004, 0.6)


KINDS = {
    "wood": lambda b, c: _wood(b, c, False), "woodh": lambda b, c: _wood(b, c, True),
    "wallstone": lambda b, c: _wall(b), "stone": lambda b, c: _stone(b, False), "slab": lambda b, c: _stone(b, True),
    "brass": lambda b, c: _brass(b), "pewter": lambda b, c: _pewter(b), "clay": _clay,
    "paper": lambda b, c: _paper(b, c, False), "pages": lambda b, c: _paper(b, c, True),
    "leather": _leather, "cloth": _cloth, "wax": _wax,
    "glow": lambda b, c: _window(b),  # the stained window, under the name `drawn.glb` gives it
    "flame": lambda b, c: b.set(Base_Color=(0, 0, 0, 1), Emission_Color=(1.0, 0.58, 0.2, 1), Emission_Strength=22),
    "glass": lambda b, c: b.set(Base_Color=(0.95, 0.93, 0.85, 1), Transmission_Weight=0.92, Roughness=0.06, IOR=1.15),
    "ink": lambda b, c: b.set(Base_Color=(*(x * 0.5 for x in c), 1), Roughness=0.6),
}
_MATS = {}


def once(key, build):
    """The material kept under `key`, made by `build(node builder)` the first time."""
    if key not in _MATS:
        b = N(key)
        build(b)
        _MATS[key] = b.m
    return _MATS[key]


def mat(kind, hexc):
    """A material by the name `drawn.glb` gives it: a kind of stuff and a colour."""
    return once(f"{kind}_{hexc.lower()}", lambda b: KINDS[kind](b, lin(hexc)))


# ── shapes ─────────────────────────────────────────────────────────────────
def link(name, me, *materials):
    for m in materials:
        me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    return o


def drop(o):
    bpy.data.objects.remove(o, do_unlink=True)


def box(o):
    c = [o.matrix_world @ Vector(v) for v in o.bound_box]
    return Vector([min(v[i] for v in c) for i in range(3)]), Vector([max(v[i] for v in c) for i in range(3)])


def block(name, lo, hi, m):
    """A box from corner to corner. The caller enters it in `OBJ`, or it stays a shadow."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=[(a + b) / 2 for a, b in zip(lo, hi)])
    o = bpy.context.object
    o.name = name
    o.scale = [b - a for a, b in zip(lo, hi)]
    bpy.ops.object.transform_apply(scale=True, location=True)
    o.data.attributes.new("tint", "FLOAT", "FACE").data.foreach_set("value", [0.9] * len(o.data.polygons))
    o.data.materials.append(m)
    return o


def grid(name, nx, ny, at, uv=None, smooth=True):
    """A sheet of nx by ny squares. `at(u, v)` gives a corner's place and `uv(u, v)` its spot on the
    picture. Returns the object and each corner's vertex index by (i, j)."""
    me, bm = bpy.data.meshes.new(name), bmesh.new()
    layer = bm.loops.layers.uv.new("photo")
    v = {(i, j): bm.verts.new(at(i / nx, j / ny)) for i in range(nx + 1) for j in range(ny + 1)}
    bm.verts.index_update()
    for i in range(nx):
        for j in range(ny):
            corners = ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))
            f = bm.faces.new([v[c] for c in corners])
            if uv:
                for l, (p, q) in zip(f.loops, corners):
                    l[layer].uv = uv(p / nx, q / ny)
    bm.to_mesh(me)
    ids = {k: q.index for k, q in v.items()}
    bm.free()
    if smooth:
        me.shade_smooth()
    return link(name, me), ids


def lathe(name, profile, n, m, swell=None):
    """Turn a line of (radius, height) round the z axis, listed in order along the line. `swell(angle, i)`
    scales the radius at the i-th point, for petals and hand-made wobble."""
    me, bm = bpy.data.meshes.new(name), bmesh.new()
    rings = []
    for i, (r, z) in enumerate(profile):
        if r == 0:
            rings.append([bm.verts.new((0, 0, z))] * n)
            continue
        turn = [2 * math.pi * k / n for k in range(n)]
        rings.append([bm.verts.new((r * w * math.cos(a), r * w * math.sin(a), z)) for a in turn for w in (swell(a, i) if swell else 1.0,)])
    for p, q in zip(rings, rings[1:]):
        for k in range(n):
            bm.faces.new(dict.fromkeys((p[k], p[(k + 1) % n], q[(k + 1) % n], q[k])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.faces.ensure_lookup_table()
    bm.to_mesh(me)
    bm.free()
    me.attributes.new("tint", "FLOAT", "FACE").data.foreach_set("value", [1.0] * len(me.polygons))
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(35))
    return link(name, me, m)


def cut_from(part):
    """The layout that shows `part` = (left, bottom, right, top) of a picture, in fractions of it."""
    return lambda u, v: (part[0] + (part[2] - part[0]) * u, part[1] + (part[3] - part[1]) * v)


def merge(objs, name):
    """Join pieces into one and enter it in `OBJ`."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        if o.data.users > 1:
            o.data = o.data.copy()
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    OBJ[name] = o
    return o


def modify(o, name, kind, **settings):
    m = o.modifiers.new(name, kind)
    for k, v in settings.items():
        setattr(m, k, v)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=name)


def turned(at, yaw):
    return Matrix.Translation(at) @ Matrix.Rotation(yaw, 4, "Z")
