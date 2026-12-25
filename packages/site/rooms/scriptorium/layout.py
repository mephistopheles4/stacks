"""The room round the app's own two bookcases, its cloth, and what a scribe leaves behind (STACKS-39, STACKS-41).

Neither bookcase is built here: the page draws both, with the owner's books. A plain box stands in for
each one's shadow, in no texture group, and `SLOTS` tells the page where the live ones go.
"""
import math
import os
import random
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import front
import rug
import vault
from dress import BIFOLIUM, PAGE_A, PAGE_B, lying, sheet
from kit import (INPUTS, MUSEUM, N, OBJ, U, block, box, cut_from, drop, grid, link, mat, merge, modify, once,
                 photo, turned)

SLOTS = {}
# the app's bookcase: `SHELF` in `src/shelf/bookcase.ts`, in units of the site; the width takes in both sides
ROW = 1.12 * U
WIDE, DEEP = 3.58 * U, 0.72 * U
ABANDONED_Y = -3.13


def spot(name, at, yaw, **extras):
    """A place for a live thing, in the site's units and axes. Its +x runs along `yaw`."""
    SLOTS[name] = {"position": [round(at[0] / U, 4), round(at[2] / U, 4), round(-at[1] / U, 4)],
                   "rotation": [0, round(math.sin(yaw / 2), 6), 0, round(math.cos(yaw / 2), 6)], **({"extras": extras} if extras else {})}


# ── shell ──────────────────────────────────────────────────────────────────
def bookcases():
    wood = mat("wood", "#4a2a1c")
    block("shadow_main", (-WIDE / 2, -DEEP / 2, 0), (WIDE / 2, DEEP / 2, 4 * ROW), wood)
    spot("slot_bookcase", (0, 0, 0), 0, width=6.4, depth=0.72, height_limit=8, caster_rows=4, caster_width=3.58, caster_depth=0.72, caster_height=4.48)
    block("shadow_abandoned", (-3.298, ABANDONED_Y - WIDE / 2, 0), (-3.298 + DEEP, ABANDONED_Y + WIDE / 2, 2 * ROW), wood)
    spot("slot_abandoned", (-3.298 + DEEP / 2, ABANDONED_Y, 0), math.pi / 2)


def shell():
    stone = mat("wallstone", "#aca18b")
    for name, lo, hi in (("left_wall", (-3.4, -6.6, -0.06), (-3.3, 0.13, 3.99)), ("right_wall", (2.5, -6.6, -0.06), (2.6, 0.13, 3.99)),
                         ("front_wall", (-3.6, -6.7, -0.06), (2.8, -6.6, 3.95))):
        OBJ[name] = block(name, lo, hi, stone)
    front_paving()
    for i, name in enumerate(("floor", "fill_floor")):
        uneven(OBJ[name], 50 + i)
    block("over", (-3.6, -6.7, 4.0), (2.8, 0.6, 4.1), stone)  # the vault is one sheet, and light must not come through it


def _tiles(lo, hi, joint):
    """(from, to, is a joint) along one axis: tiles of 0.61 m with a 10 mm joint, one joint at `joint`."""
    out, q, k = [], lo, math.floor((lo - joint) / 0.62)
    while q < hi - 1e-6:
        a, b = joint + k * 0.62, joint + k * 0.62 + 0.01
        for end, sunk in ((a, False), (b, True)):
            if q < min(end, hi) - 1e-6:
                out.append((q, min(end, hi), sunk))
                q = min(end, hi)
        k += 1
    return out


def front_paving():
    """The drawn floor's own tiles, carried on to the front wall."""
    r = random.Random(41)
    xs, ys = _tiles(-3.3, 2.5, 2.275), _tiles(-6.6, -4.173, -4.178)
    me, bm = bpy.data.meshes.new("fill_floor"), bmesh.new()
    tint, start = bm.faces.layers.float.new("tint"), bm.faces.layers.float_vector.new("shift")
    grout = (0.91, Vector([r.uniform(0, 9) for _ in range(3)]))

    def face(points, look):
        f = bm.faces.new([bm.verts.new(p) for p in points])
        f[tint], f[start] = look

    def raised(i, j):
        return 0 <= i < len(xs) and 0 <= j < len(ys) and not (xs[i][2] or ys[j][2])

    for i, (x0, x1, _) in enumerate(xs):
        for j, (y0, y1, _) in enumerate(ys):
            up = raised(i, j)
            z = 0.0 if up else -0.008
            face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], (r.uniform(0.76, 1.12), Vector([r.uniform(0, 9) for _ in range(3)])) if up else grout)
            if up:
                continue
            for near, (a, b) in (((i - 1, j), ((x0, y0), (x0, y1))), ((i + 1, j), ((x1, y1), (x1, y0))),
                                 ((i, j - 1), ((x1, y0), (x0, y0))), ((i, j + 1), ((x0, y1), (x1, y1)))):
                if raised(*near):  # the side of the tile beside this joint
                    face([(*a, z), (*b, z), (*b, 0), (*a, 0)], grout)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(me)
    bm.free()
    paving = mat("slab", "#8f8474")
    OBJ["fill_floor"] = link("fill_floor", me, paving)
    block("under_floor", (-3.6, -6.7, -0.12), (2.8, -4.174, -0.05), paving)


def uneven(o, seed):
    """Every tile sunk a little and tipped a little, as old paving is. Never up: things stand on it."""
    r = random.Random(seed)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    left = {f for f in bm.faces if f.normal.z > 0.99 and all(abs(v.co.z) < 1e-4 for v in f.verts)}
    while left:
        tile, todo = set(), [left.pop()]
        while todo:
            f = todo.pop()
            tile.update(f.verts)
            for g in {g for v in f.verts for g in v.link_faces} & left:
                left.remove(g)
                todo.append(g)
        mid = sum((v.co for v in tile), Vector()) / len(tile)
        down, tx, ty = r.uniform(0.0, 0.0025), r.gauss(0, 0.0028), r.gauss(0, 0.0028)
        lifts = {v: tx * (v.co.x - mid.x) + ty * (v.co.y - mid.y) for v in tile}
        top = max(lifts.values())
        for v, z in lifts.items():
            v.co.z += z - top - down
    bm.to_mesh(o.data)
    bm.free()


def _move(name, m):
    OBJ[name].matrix_world = m @ OBJ[name].matrix_world
    bpy.context.view_layer.update()


def on_the_cases():
    """The jars, the scrolls and the hutch were drawn round a case 0.9 m high, which `drawn.glb` leaves
    out. They move onto the app's: down to its top, 0.30 m along the wall, and the hutch 0.76 as deep.
    The ladder leans beside the main case."""
    down = Matrix.Translation((0, -0.30, 2 * ROW - 0.9))
    for name in [n for n in OBJ if n.startswith(("jar_", "top_scroll_"))]:
        _move(name, down)
    _move("hutch", down @ Matrix.Translation((-3.3, 0, 0)) @ Matrix.Diagonal((0.76, 1, 1, 1)) @ Matrix.Translation((3.3, 0, 0)))
    lo, hi = box(OBJ["ladder"])
    _move("ladder", turned((0.92, 0.125, 0), 0.05) @ Matrix.Scale(0.85, 4) @ Matrix.Translation((-(lo.x + hi.x) / 2, -0.125, 0)))


def stacks(tops):
    """The floor stacks, bare on top: the app lays the wishlist there."""
    merge([lying("gospel", (-0.95, -3.55, 0.001), 0.7, 0.30, 0.39, 0.09), lying("gotha", (-0.94, -3.54, 0.092), 0.95, 0.25, 0.34, 0.065),
           lying("gotha", (2.12, -3.72, 0.001), -0.4, 0.29, 0.38, 0.08), lying("gospel", (2.12, -3.71, 0.082), -0.15, 0.25, 0.33, 0.06)], "stacks_ab")
    for i, (at, yaw) in enumerate((*tops, ((-0.94, -3.54, 0.158), 0.95))):
        spot(f"slot_wishlist_{i}", at, yaw + math.pi / 2)


# ── cloth ──────────────────────────────────────────────────────────────────
def settle(o, solids, frames, mass, bend, stiff, gap=0.006, pins=None):
    """Let a sheet fall on the solids and freeze it where it lies. A pinned sheet hangs, and is not
    held off itself."""
    side = bpy.data.scenes.new("cloth")
    side.collection.objects.link(o)
    for q in solids:
        side.collection.objects.link(q)
        q.modifiers.new("collision", "COLLISION")
        q.collision.thickness_outer = 0.004
        q.collision.cloth_friction = 60
    m = o.modifiers.new("cloth", "CLOTH")
    st = m.settings
    st.quality, st.mass, st.air_damping = 10, mass, 2.0
    st.tension_stiffness = st.compression_stiffness = stiff
    st.shear_stiffness, st.bending_stiffness, st.bending_damping = stiff * 0.6, bend, 1.0
    if pins:
        o.vertex_groups.new(name="pin").add(pins, 1.0, "REPLACE")
        st.vertex_group_mass = "pin"
    cs = m.collision_settings
    cs.collision_quality, cs.distance_min, cs.friction = 4, gap, 60
    cs.use_self_collision, cs.self_distance_min = not pins, 0.006
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    for f in range(1, frames + 1):
        side.frame_set(f)
    dg = side.view_layers[0].depsgraph
    lain = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    o.modifiers.remove(m)
    o.data = lain
    for q in solids:
        drop(q)
    bpy.data.scenes.remove(side)
    lain.shade_smooth()


def _solid(name, lo, hi):
    return block(name, lo, hi, mat("stone", "#888888"))


def _woven(b, path):
    d = b.n("HueSaturation", {"Color": b.laid(photo(path)), "Saturation": 0.95, "Value": 0.9}).outputs[0]
    thread = b.noise(420, 2)
    b.link(b.mul(d, b.ramp(thread, (0.3, 0.72), (0.7, 1.15)), b.grime(0.05, 0.2, 0.9)), "Base Color")
    b.set(Roughness=1, Sheen_Weight=0.15)
    b.bump(thread, 0.002, 0.8)


def tapestry(name, file, crop, size, frame, seed):
    """Heavy cloth, a little wider than its rod, held by rings and left to hang."""
    w, h = size
    r = random.Random(seed)
    nx, ny = round(w / 0.02), round(h / 0.02)
    rings = max(4, round(w / 0.19))
    steps = [r.uniform(0.75, 1.3) for _ in range(rings)]
    knots = [sum(steps[:i]) / sum(steps) for i in range(rings + 1)]
    depth = [r.uniform(0.018, 0.045) for _ in range(rings)]

    def at(u, v):
        k = max(i for i in range(rings) if knots[i] <= u + 1e-9)
        sag = math.sin(math.pi * (u - knots[k]) / (knots[k + 1] - knots[k])) ** 2
        return (u - 0.5) * w, -0.022 - depth[k] * sag * (0.5 + 0.5 * v), h * v - 0.018 * sag * v ** 6

    o, ids = grid(name, nx, ny, at, cut_from(crop))
    pins = sorted({ids[min(nx, max(0, round(k * nx) + e)), ny] for k in knots for e in (-1, 0, 1)})
    settle(o, [_solid("behind", (-w, 0.0, -0.6), (w, 0.1, h + 0.3))], 70, mass=0.5, bend=1.6, stiff=25, gap=0.004, pins=pins)
    o.data.materials.append(once("woven_" + name, lambda b: _woven(b, os.path.join(MUSEUM, file))))
    brass = mat("brass", "#a07a3c")
    bpy.ops.mesh.primitive_cylinder_add(radius=0.013, depth=w + 0.16, vertices=16)
    rod = bpy.context.object
    rod.matrix_world = Matrix.Translation((0, -0.03, h + 0.034)) @ Matrix.Rotation(math.pi / 2, 4, "Y")
    metal = [rod]
    for k in knots:
        bpy.ops.mesh.primitive_torus_add(major_radius=0.02, minor_radius=0.003, major_segments=20, minor_segments=8,
                                         location=((k - 0.5) * w, -0.027, h + 0.016), rotation=(0, math.pi / 2 + r.uniform(-0.2, 0.2), r.uniform(-0.25, 0.25)))
        metal.append(bpy.context.object)
    bpy.context.view_layer.update()
    tip = frame @ Matrix.Rotation(r.uniform(-0.006, 0.006), 4, "Y")  # a hair out of level, as anything hung by hand
    for q in metal:
        q.data.materials.append(brass)
    for q in (o, *metal):
        q.matrix_world = tip @ q.matrix_world
    bpy.context.view_layer.update()
    merge([o, *metal], name)


def _wool(b):
    uv = b.n("UVMap", uv_map="photo").outputs[0]
    along = b.n("SeparateXYZ", {"Vector": uv}).outputs["X"]
    band = 0.0
    for at, half in ((0.07, 0.022), (0.12, 0.010), (0.88, 0.010), (0.93, 0.022)):
        band = b.math("MAXIMUM", band, b.math("LESS_THAN", b.math("ABSOLUTE", b.math("SUBTRACT", along, at), 0.0), half))
    weave = b.n("TexWave", {"Vector": b.moved(uv, Scale=(1.7, 1.0, 1.0)), "Scale": 34.0, "Distortion": 1.2}, bands_direction="DIAGONAL").outputs["Fac"]
    dye = b.mix(band, (0.055, 0.082, 0.10), (0.42, 0.33, 0.21))
    b.link(b.mul(dye, b.ramp(weave, (0.0, 0.72), (1.0, 1.15)), b.ramp(b.noise(6, 5), (0.3, 0.75), (0.7, 1.2)), b.grime(0.03, 0.2, 0.9)), "Base Color")
    b.set(Roughness=1, Sheen_Weight=0.4)
    b.bump(b.add(weave, b.scale(b.noise(300, 3), 0.8)), 0.0016, 0.9)


def blanket():
    """A wool blanket thrown over the chest. It falls on the chest's hull, which has no gaps to catch in."""
    chest = OBJ["chest"]
    lo, hi = box(chest)
    v = np.zeros(len(chest.data.vertices) * 3, np.float32)
    chest.data.vertices.foreach_get("co", v)
    me, bm = bpy.data.meshes.new("hull"), bmesh.new()
    for p in v.reshape(-1, 3)[::9]:
        bm.verts.new(chest.matrix_world @ Vector(p.tolist()))
    bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.delete(bm, geom=[q for q in bm.verts if not q.link_faces], context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    middle = turned((lo.x + 0.70 * (hi.x - lo.x), (lo.y + hi.y) / 2 - 0.10, hi.z + 0.09), math.radians(78))

    def at(u, q):
        x, y = (u - 0.5) * 1.05, (q - 0.5) * 0.62
        return middle @ Vector((x, y, 0.03 * (math.sin(x * 9 + 1.1) * math.cos(y * 11) + 0.5 * math.sin(x * 21 - y * 15))))

    o, _ = grid("throw", 76, 46, at, lambda u, q: (u, q))
    settle(o, [link("hull", me), _solid("under", (-4, -2, -0.1), (0, 0.12, 0.002)), _solid("behind", (-4, 0.127, -0.1), (0, 0.3, 2))],
           75, mass=0.35, bend=0.12, stiff=9)
    o.data.materials.append(once("wool", _wool))
    modify(o, "thick", "SOLIDIFY", thickness=0.005, offset=1)
    OBJ["throw"] = o


def _carpet(b, img):
    pile, d = b.noise(300, 3), b.laid(img)
    b.link(b.mul(d, b.ramp(pile, (0.3, 0.55), (0.7, 1.05)), b.ramp(b.noise(1.6, 6), (0.35, 0.8), (0.7, 1.1))), "Base Color")
    b.set(Roughness=1, Sheen_Weight=0.2)
    b.bump(pile, 0.002, 0.8)


def _plain(name, colour, rough):
    b = N(name)
    b.set(Base_Color=(*colour, 1), Roughness=rough)
    return b.m


def carpet(name, file, middle, size, yaw, *, fold, feet, push, squares):
    """The reading corner's carpet builder: a bound edge, a tied fringe, and a fold simulated as cloth.
    `middle` and `size` are metres; `fold`, `feet` and `push` are `rug.FOLD`, `rug.RUCK` and `rug.PUSH`,
    in the carpet's own axes and the site's units; `squares` is how finely it is cut each way."""
    rug.SX, rug.SY = size[0] / U, size[1] / U
    rug.FOLD, rug.RUCK, rug.PUSH = fold, feet, push
    rug.FIELD = rug._simulate()
    me, shown = rug._rug_mesh(nx=squares[0], ny=squares[1])
    uv = me.uv_layers.new(name="photo").data
    for l in me.loops:
        x, y = shown[l.vertex_index]
        uv[l.index].uv = (0.5 - y / rug.SY, 0.5 + x / rug.SX)
    img = bpy.data.images.load(os.path.join(INPUTS, "derived", file), check_existing=False)
    rug._bind(img)
    img.pack()  # the binding is painted in memory only, and the room is saved to a file
    o = link(name, me, once("carpet_" + name, lambda b: _carpet(b, img)))
    with tempfile.TemporaryDirectory() as folder:  # the builder writes its cord to disk and reads it back
        fringe, _ = rug._fringe(o, _plain, folder)
        for m in fringe.data.materials:
            for n in m.node_tree.nodes:
                if n.type == "TEX_IMAGE":
                    n.image.pack()
    # a sheet layout of its own, each cord a straight strip, as a curled one unwrapped is ragged
    strips = fringe.data.uv_layers["bake"]
    strips.name, strips.active_render = "strips", True
    for l, k in zip(strips.data, fringe.data.uv_layers["UVMap"].data):
        l.uv = (k.uv[0] * 0.009, k.uv[1] * 0.24)  # a cord's width and length
    place = turned((*middle, 0.001), yaw) @ Matrix.Scale(U, 4)
    for key, q in ((name, o), (name + "_fringe", fringe)):
        q.data.transform(place)
        q.matrix_world = Matrix.Identity(4)
        q.data.shade_smooth()
        q.name = key
        OBJ[key] = q


def carpets():
    carpet("large_rug", "rug-met-446642.png", (0.95, -2.45), (2.92, 2.00), math.radians(1.6),
           fold=(0.24, 2.6, 0.09), feet=(-2.55, 0.0), push=0.22, squares=(240, 130))
    # by the window, at its real size: caught by a foot, and never pulled straight
    drop(OBJ.pop("small_rug"))
    OBJ["stack_c"].matrix_world.translation.x += 0.10  # off the carpet's fringe
    carpet("small_rug", "rug-cma-2015-61.png", (-2.40, -1.02), (1.72, 1.04), math.radians(-3.4),
           fold=(0.17, 2.1, 0.06), feet=(0.25, 0.0), push=0.18, squares=(200, 104))


# ── small things ───────────────────────────────────────────────────────────
def ribbon(name, points, width, material, seed):
    """A flat strip through points, a little twisted."""
    r = random.Random(seed)
    p = [Vector(q) for q in points]
    line = []
    for i in range(len(p) - 1):
        a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, len(p) - 1)]
        for s in (k / 8 for k in range(8)):
            line.append(0.5 * ((2 * b) + (c - a) * s + (2 * a - 5 * b + 4 * c - d) * s * s + (3 * b - a - 3 * c + d) * s ** 3))
    line.append(p[-1])
    me, bm = bpy.data.meshes.new(name), bmesh.new()
    across = prev = None
    for i, q in enumerate(line):
        t = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
        side = t.cross(Vector((0, 0, 1)))
        side = side.normalized() if side.length > 0.2 else across
        across = side if across is None else (across * 0.6 + side * 0.4).normalized()
        half = Matrix.Rotation(0.25 * math.sin(i * 0.33 + r.uniform(0, 0.4)), 3, t) @ across * width / 2
        row = (bm.verts.new(q - half), bm.verts.new(q + half))
        if prev:
            bm.faces.new((prev[0], row[0], row[1], prev[1]))
        prev = row
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    return link(name, me, material)


def bits():
    """The open book's marker, scraps on the floor and drops of wax."""
    desk, top = box(OBJ["desk"])[0], box(OBJ["desk"])[1].z
    lo, hi = box(OBJ["open_book"])
    x, y = (lo.x + hi.x) / 2, lo.y
    out = [ribbon("marker", [(x, y + 0.05, hi.z - 0.012), (x + 0.002, y + 0.005, hi.z - 0.014), (x + 0.012, y - 0.02, top + 0.012), (x + 0.035, y - 0.055, top + 0.003),
                             (x + 0.05, desk.y - 0.004, top + 0.003), (x + 0.056, desk.y - 0.018, top - 0.02), (x + 0.05, desk.y - 0.016, top - 0.13)],
                  0.011, mat("cloth", "#7a1f1a"), 1)]
    for seed, ((file, _), crop, size, at, yaw, curl) in enumerate((
            (PAGE_A, (0.12, 0.55, 0.55, 0.85), (0.115, 0.085), (0.28, -3.20, 0.021), 0.9, (0.018, 0.0, 0.012, 0.004)),
            (BIFOLIUM, (0.55, 0.1, 0.9, 0.6), (0.15, 0.20), (2.33, -3.30, 0.021), -0.6, (0.0, 0.03, 0.008, 0.02)),
            (PAGE_B, (0.2, 0.2, 0.5, 0.4), (0.09, 0.06), (0.36, -1.22, 0.002), 0.3, (0.005, 0.002, 0.007, 0.0))), 20):
        out.append(sheet("scrap", os.path.join(MUSEUM, file), crop, size, at, yaw, curl, seed))
    lo, hi = box(OBJ["desk_candlestick"])
    r = random.Random(5)
    for _ in range(7):
        a, q, s = r.uniform(0, 6.28), r.uniform(0.075, 0.12), r.uniform(0.003, 0.0075)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=1, location=((lo.x + hi.x) / 2 + q * math.cos(a), (lo.y + hi.y) / 2 + q * math.sin(a), top + 0.0005))
        drip = bpy.context.object
        drip.scale = (s * r.uniform(0.9, 1.5), s, s * 0.3)
        drip.data.materials.append(mat("paper", "#e6d8b6"))
        drip.data.shade_smooth()
        out.append(drip)
    bpy.context.view_layer.update()
    merge(out, "bits")


def lay_out(tops):
    """Everything in this file, in order. `tops` is what `dress.dress` returned."""
    bookcases()
    shell()
    on_the_cases()
    stacks(tops)
    tapestry("tapestry_back", "1960.176.1.jpg", (0.245, 0.03, 0.80, 0.985), (1.16, 1.72), Matrix.Translation((1.76, 0.122, 0.70)), 3)
    tapestry("right_tapestry", "1960.176.3.jpg", (0.02, 0.03, 0.98, 0.985), (1.70, 1.255), turned((2.495, -0.93, 1.08), -math.pi / 2), 8)
    blanket()
    carpets()
    vault.vault()
    front.front()
    bits()
