"""The scanned pieces, the bound volumes and the written sheets (STACKS-39).

`dress()` runs after `shapes.load()`: it sets the scans where the drawing keeps a place for them, and
lays books and pages on the drawn desk.
"""
import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from kit import (MET, MUSEUM, OBJ, POLYHAVEN, SKETCHFAB, box, cut_from, drop, grid, link, mat, merge,
                 modify, once, photo, scene, turned)

CARPET = 0.016  # the carpet's top, where the chair and the desk's floor stacks stand
AGED = (1.0, 0.86, 0.66)  # what multiplies a museum's white page into candle-lit parchment


# ── scans ──────────────────────────────────────────────────────────────────
def bring(path):
    """A glTF file's meshes, each with its place in the file kept."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    meshes = [o for o in new if o.type == "MESH"]
    for o in meshes:
        w = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = w
    for o in new:
        if o.type != "MESH":
            drop(o)
    return meshes


def polyhaven(name, file=None):
    return bring(os.path.join(POLYHAVEN, name, (file or name) + ".gltf"))


def sketchfab(name):
    return bring(os.path.join(SKETCHFAB, name + ".glb"))


def _thin(o, ratio):
    """Fewer triangles. The seams glTF splits are welded first, or thinning tears them open."""
    with bpy.context.temp_override(object=o, active_object=o):
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bm = bmesh.new()
    bm.from_mesh(o.data)
    size = max(max(v.co[i] for v in bm.verts) - min(v.co[i] for v in bm.verts) for i in range(3))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=size * 1e-5)
    bm.to_mesh(o.data)
    bm.free()
    modify(o, "thin", "DECIMATE", ratio=ratio)
    o.data.shade_smooth()
    o.data.set_sharp_from_angle(angle=math.radians(40))


def put(meshes, name, at, yaw=0.0, height=None, width=None, ratio=None, stretch=(1, 1, 1)):
    """A scan, stood on its foot at a point and sized by its height or its width."""
    o = merge(meshes, name)
    if ratio:
        _thin(o, ratio)
    v = np.zeros(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get("co", v)
    a, b = (tuple(float(q) for q in f(v.reshape(-1, 3), 0)) for f in (np.min, np.max))
    k = height / (b[2] - a[2]) if height else width / (b[0] - a[0])
    o.matrix_world = turned(at, yaw) @ Matrix.Diagonal((k * stretch[0], k * stretch[1], k * stretch[2], 1)) \
        @ Matrix.Translation((-(a[0] + b[0]) / 2, -(a[1] + b[1]) / 2, -a[2]))
    bpy.context.view_layer.update()
    return o


def _darken(o, colour):
    """Multiply every material's own picture by a colour."""
    for m in o.data.materials:
        t = m.node_tree
        p = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
        src = p.inputs["Base Color"].links[0].from_socket
        x = t.nodes.new("ShaderNodeVectorMath")
        x.operation, x.inputs[1].default_value = "MULTIPLY", colour
        t.links.new(src, x.inputs[0])
        t.links.new(x.outputs[0], p.inputs["Base Color"])


def _dull(o, polish=0.12):
    """Take the polish off: the window's glare, baked in, would stay put as the visitor moves. Real metal keeps its own."""
    for m in o.data.materials:
        p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        metal = p.inputs["Metallic"]
        if not metal.links and metal.default_value > 0.5:
            continue
        p.inputs["Specular IOR Level"].default_value = polish
        p.inputs["Coat Weight"].default_value = 0.0
        for l in metal.links:
            m.node_tree.links.remove(l)
        metal.default_value = 0.0


def _capital():
    """The scanned capital, in place of the drawn one."""
    col = OBJ["column"]
    bm = bmesh.new()
    bm.from_mesh(col.data)
    drawn = [f for f in bm.faces if 1.40 < f.calc_center_median().z < 1.73 and math.hypot(*f.calc_center_median().xy) > 0.112]
    bmesh.ops.delete(bm, geom=drawn, context="FACES")
    bm.to_mesh(col.data)
    bm.free()
    foot = col.matrix_world.translation
    put(sketchfab("corinthian_capital"), "capital", (foot.x, foot.y, foot.z + 1.365), 0.4, height=0.385, ratio=0.5, stretch=(1.22, 1.22, 1.0))


def scans(desk_top):
    put(polyhaven("WoodenChair_01"), "chair", (1.60, -1.66, CARPET), -0.17, height=1.52, stretch=(1.16, 1.06, 1.0))
    put(polyhaven("treasure_chest", "treasure_chest_2k"), "chest", (-2.35, -0.119, 0), width=1.028, ratio=0.15)
    _dull(put(polyhaven("GothicCabinet_01"), "cabinet", (-2.80, -1.75, 0.002), math.pi / 2, height=2.0))
    glass = put(sketchfab("hourglass"), "hourglass", (2.11, -2.56, desk_top), 0.3, height=0.26, ratio=0.35)
    for s in glass.material_slots:  # the scan's own glass bakes black
        if "Surface2" in s.material.name:
            s.material = mat("glass", "#f4ead2")
    _dull(put(sketchfab("celestial_globe"), "globe", (-0.72, -0.74, 0.002), 0.5, height=0.88, ratio=0.35), 0.0)
    put(sketchfab("medieval_glazed_jug_of_clay"), "jug", (-0.98, -1.42, 0.002), 0.8, height=0.34, ratio=0.015)
    _capital()
    chained = sketchfab("chained_medieval_library_book")
    for o in [o for o in chained if o.name.startswith("Base")]:  # the scan's own table
        chained.remove(o)
        drop(o)
    put(chained, "chained_book", (1.12, -2.20, desk_top), 1.57, height=0.27, ratio=0.12)
    stool = put(polyhaven("wooden_stool_02"), "stool", (-0.30, -1.72, 0.014), 0.5, width=0.52)
    _darken(stool, (0.34, 0.24, 0.17))  # a dark oak, not bleached pine
    _dull(stool, 0.0)  # its flat top mirrors the window even at a trace of polish
    a, b, spare = polyhaven("brass_goblets")
    drop(spare)
    put([a], "goblet_a", (-0.34, -1.73, box(stool)[1].z - 0.012), height=0.19)
    put([b], "goblet_b", (0.65, -2.66, desk_top), height=0.17)


# ── bound volumes ──────────────────────────────────────────────────────────
# photograph, the binding's part of it, the spine's leather, brightness
COVER = {"gospel": ("1952.465.jpg", (0.150, 0.135, 0.850, 0.930), "#5a2418", 1.15),
         "gotha": ("1962.287.jpg", (0.095, 0.035, 0.905, 0.965), "#4a2c1c", 1.5)}


def _cover(b, path, bright):
    d = b.laid(photo(path))
    b.link(b.mul(d, b.math("ADD", bright, 0.0), b.grime(0.02, 0.2, 0.9)), "Base Color")
    b.set(Roughness=0.72, Specular_IOR_Level=0.3)
    b.bump(b.grey(d), 0.006, 0.9)


def folio(which, w, h, t, place):
    """A bound volume: the museum's photograph on the boards, a ribbed leather spine, a block of leaves."""
    file, crop, hexc, bright = COVER[which]
    at = cut_from(crop)
    me, bm = bpy.data.meshes.new("folio"), bmesh.new()
    uv = bm.loops.layers.uv.new("photo")

    def board(a, b, material):
        vs = [bm.verts.new((x, y, z)) for z in (a[2], b[2]) for x, y in ((a[0], a[1]), (b[0], a[1]), (b[0], b[1]), (a[0], b[1]))]
        for q in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            f = bm.faces.new([vs[i] for i in q])
            f.material_index = material
            for l in f.loops:
                l[uv].uv = at(min(max(l.vert.co.x / w, 0), 1), min(max(l.vert.co.y / h, 0), 1))

    thick = 0.007
    board((0, 0, 0), (w, h, thick), 0)
    board((0, 0, t - thick), (w, h, t), 0)
    board((0.006, 0.007, thick), (w - 0.007, h - 0.007, t - thick), 1)
    ribs = [(0, 1.0)]
    for q in (0.14, 0.32, 0.5, 0.68, 0.86):
        ribs += [(q * h - 0.011, 1.0), (q * h - 0.006, 1.35), (q * h + 0.006, 1.35), (q * h + 0.011, 1.0)]
    ribs += [(h, 1.0)]
    rings = [[bm.verts.new((-0.011 * g * math.sin(a), y, t / 2 - (t / 2 + 0.002 * (g - 1) / 0.35) * math.cos(a))) for a in np.linspace(0, math.pi, 9)] for y, g in ribs]
    for r0, r1 in zip(rings, rings[1:]):
        for i in range(8):
            bm.faces.new((r0[i], r0[i + 1], r1[i + 1], r1[i])).material_index = 2
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    cover = once("cover_" + which, lambda b: _cover(b, os.path.join(MUSEUM, file), bright))
    o = link("folio", me, cover, mat("pages", "#d2c196"), mat("leather", hexc))
    modify(o, "edges", "BEVEL", width=0.0018, segments=2, limit_method="ANGLE", angle_limit=1.0)
    o.matrix_world = place
    return o


def lying(which, at, yaw, w, h, t):
    return folio(which, w, h, t, turned(at, yaw) @ Matrix.Translation((-w / 2, -h / 2, 0)))


def propped(which, at, yaw, tilt, w, h, t):
    """Stood on its foot, leaning back; its cover faces -y before the turn."""
    return folio(which, w, h, t, turned(at, yaw) @ Matrix.Rotation(math.pi / 2 - tilt, 4, "X") @ Matrix.Translation((-w / 2, 0, 0)))


def again(name, at, yaw, k, new=None):
    """A second copy of a piece, turned and scaled about the middle of its foot. Named, it is a piece
    of its own."""
    src = OBJ[name]
    o = src.copy()
    o.data = src.data.copy()
    scene.collection.objects.link(o)
    lo, hi = box(src)
    o.matrix_world = turned(at, yaw) @ Matrix.Scale(k, 4) @ Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z)) @ src.matrix_world
    bpy.context.view_layer.update()
    if new:
        o.name = new
        OBJ[new] = o
    return o


def volumes():
    """The volumes on the floor by the desk and the main bookcase, and one on the desk's own pile.
    Returns the top of each floor stack, where the app lays wishlist books: (place, yaw)."""
    desk = box(OBJ["desk"])[0]
    lo, hi = box(OBJ["desk_pile"])
    middle, tall = ((lo.x + hi.x) / 2, (lo.y + hi.y) / 2), 1.25 * (hi.z - lo.z)
    pile, pair = (desk.x - 0.26, desk.y + 0.62), (desk.x - 0.60, desk.y + 0.22)
    merge([again("desk_pile", (*pile, CARPET), 0.1, 1.25),
           lying("gotha", (*pile, CARPET + tall + 0.001), 0.35, 0.27, 0.36, 0.075),
           lying("gospel", (*pair, CARPET), 0.55, 0.29, 0.38, 0.085),
           lying("gotha", (*pair, CARPET + 0.086), 0.22, 0.24, 0.33, 0.06),
           propped("gospel", (-0.86, -0.055, 0.004), 0.05, 0.20, 0.36, 0.47, 0.08),
           propped("gotha", (-1.20, -0.03, 0.004), -0.09, 0.24, 0.33, 0.44, 0.07)], "floor_books")
    merge([OBJ["desk_pile"], lying("gospel", (middle[0] + 0.01, middle[1], hi.z + 0.001), 0.30, 0.215, 0.285, 0.055)], "desk_pile")
    return [((*pair, CARPET + 0.1465), 0.22), ((*pile, CARPET + tall + 0.0765), 0.35)]


# ── written sheets ─────────────────────────────────────────────────────────
PAGE_A = ("2022.134.a.jpg", (0.075, 0.055, 0.905, 0.925))
PAGE_B = ("2022.134.b.jpg", (0.075, 0.075, 0.915, 0.90))
ANTIPHONARY = ("1930.661.jpg", (0.02, 0.02, 0.97, 0.98))
BIFOLIUM = ("1985.60.b.jpg", (0.02, 0.015, 0.985, 0.985))


def written(path, tone, gamma):
    """A photograph of a real page, stained and yellowed."""
    def build(b):
        t = b.n("Gamma", {"Color": b.laid(photo(path)), "Gamma": gamma}).outputs[0]
        stain = b.mix(b.ramp(b.noise(9, 6), (0.4, 0.0), (0.7, 1.0)), (1, 1, 1), (0.66, 0.48, 0.30))
        b.link(b.mul(b.times(b.times(t, stain), tone), b.grime(0.03, 0.15, 0.8)), "Base Color")
        b.set(Roughness=0.8)
        b.bump(b.noise(60, 5), 0.0015, 0.5)
    return once(f"written_{os.path.basename(path)}_{tone}", build)


def sheet(name, path, crop, size, at, yaw, curl, seed, tone=AGED, gamma=1.25):
    """One leaf of parchment. `curl` is how far each corner lifts, anticlockwise from the near left."""
    n, phase = 28, random.Random(seed).uniform(0, 6)
    corners = tuple(zip(((0, 0), (1, 0), (1, 1), (0, 1)), curl))

    def place(u, v):
        edge = 0.0012 * math.sin(v * n * 0.6 + phase) * (u in (0, 1)) + 0.001 * math.sin(u * n * 0.5 + phase) * (v in (0, 1))
        lift = sum(h * max(0.0, 1 - math.hypot(u - x, v - y) / 0.55) ** 2 for (x, y), h in corners)
        lift += 0.0015 * (1 + math.sin(u * 5 + phase) * math.cos(v * 4))
        return (u - 0.5) * size[0] + edge, (v - 0.5) * size[1] + edge, lift

    o, _ = grid(name, n, n, place, cut_from(crop))
    o.data.materials.append(written(path, tone, gamma))
    o.matrix_world = turned(at, yaw)
    return o


def _leaf(name, x0, x1, page, tone):
    """A written leaf laid just over one of the open book's pages, following its curve."""
    book = OBJ["open_book"]
    tree = BVHTree.FromObject(book, bpy.context.evaluated_depsgraph_get())
    corners = [Vector(v) for v in book.bound_box]
    lo = [min(c[i] for c in corners) for i in range(3)]
    size = [max(c[i] for c in corners) - lo[i] for i in range(3)]
    n = 24
    row = []
    for i in range(n + 1):  # one height for each line down the page, clear of the drawn ink
        x = lo[0] + size[0] * (x0 + (x1 - x0) * i / n)
        hits = [tree.ray_cast(Vector((x, lo[1] + size[1] * q, lo[2] + size[2] + 0.05)), Vector((0, 0, -1)))[0] for q in np.linspace(0.12, 0.88, 40)]
        row.append(max(h.z for h in hits if h))
    for _ in range(2):
        row = [(row[max(i - 1, 0)] + 2 * row[i] + row[min(i + 1, n)]) / 4 for i in range(n + 1)]
    file, crop = page
    o, _ = grid(name, n, n, lambda u, v: (lo[0] + size[0] * (x0 + (x1 - x0) * u), lo[1] + size[1] * (0.09 + 0.82 * v), row[round(u * n)] + 0.0012), cut_from(crop))
    o.data.materials.append(written(os.path.join(MUSEUM, file), tone, 1.25))
    o.matrix_world = book.matrix_world
    OBJ[name] = o


def pages():
    """The sheets on the desk, on top of the drawn papers, and the open book's two pages."""
    top = box(OBJ["papers"])[0].z
    for name, (file, crop), size, at, yaw, curl, seed in (
            ("letter_a", PAGE_B, (0.235, 0.335), (1.99, -2.42, top + 0.001), -0.35, (0.0, 0.016, 0.0, 0.012), 3),
            ("letter_b", PAGE_A, (0.235, 0.335), (1.94, -2.70, top + 0.0045), 0.28, (0.006, 0.014, 0.004, 0.0), 4),
            ("bifolio", BIFOLIUM, (0.47, 0.325), (1.57, -2.665, top + 0.0052), -0.13, (0.004, 0.003, 0.0, 0.006), 5)):
        OBJ[name] = sheet(name, os.path.join(MUSEUM, file), crop, size, at, yaw, curl, seed)
    OBJ["engraving"] = sheet("engraving", os.path.join(MET, "jerome-336229.jpg"), (0.04, 0.03, 0.96, 0.97), (0.25, 0.32), (1.20, -2.76, top + 0.0045),
                             0.16, (0.010, 0.0, 0.022, 0.004), 2, tone=(1.0, 0.86, 0.64), gamma=1.15)
    _leaf("leaf_left", 0.055, 0.475, ANTIPHONARY, (1.0, 0.88, 0.70))
    _leaf("leaf_right", 0.525, 0.945, PAGE_B, (1.0, 0.88, 0.70))


def dress():
    """Everything in this file, in order. Returns the floor stacks' tops, as `volumes` does."""
    _dull(OBJ["desk"], 0.04)
    scans(box(OBJ["desk"])[1].z)
    tops = volumes()
    pages()
    return tops
