"""The front wall and the floor before it: the door, the lectern, the pot of scrolls, the bench, the
wall candle, the runner and the sea chart (STACKS-41)."""
import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

from dress import AGED, again, lying, polyhaven, put, sheet, written
from kit import INPUTS, MUSEUM, OBJ, block, cut_from, grid, lathe, link, mat, merge, modify, once, turned
from shapes import FLAMES

WALL = -6.60
DOOR = 0.55  # the middle of the right bay
OAK, DARK, IRON = ("wood", "#5c4230"), ("woodh", "#4a3224"), ("pewter", "#4a4642")
CHART = os.path.join(INPUTS, "loc", "2008628167.jpg")
HOURS = os.path.join(MUSEUM, "2006.12.a.jpg")


# ── the door ───────────────────────────────────────────────────────────────
def _stones(name, blocks, colour="#d2c8b2"):
    """Cut stones, each a flat outline (x, z) pushed from the wall to its own depth, with worn edges."""
    r = random.Random(name)
    me, bm = bpy.data.meshes.new(name), bmesh.new()
    tint, shift = bm.faces.layers.float.new("tint"), bm.faces.layers.float_vector.new("shift")
    for outline, depth in blocks:
        depth += r.uniform(-0.004, 0.004)
        look = r.uniform(0.80, 1.10), Vector([r.uniform(0, 9) for _ in range(3)])
        back, front = ([bm.verts.new((x, y, z)) for x, z in outline] for y in (0.0, depth))
        faces = [bm.faces.new(front)] + [bm.faces.new((back[i], back[(i + 1) % len(back)], front[(i + 1) % len(back)], front[i])) for i in range(len(back))]
        for f in faces:
            f[tint], f[shift] = look
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = link(name, me, mat("stone", colour))
    modify(o, "worn", "BEVEL", width=0.009, segments=2, limit_method="ANGLE", angle_limit=0.6)
    o.data.shade_smooth()
    o.data.set_sharp_from_angle(angle=math.radians(50))
    return o


def door():
    put(polyhaven("large_castle_door"), "door", (DOOR, WALL + 0.115, 0.03), math.pi, height=2.35)
    # the opening's outline: straight to 1.93 m, then one arc about a point 1.444 m up
    foot, middle, inner = 0.03, 1.444, 0.925
    half = 0.79
    lean = math.asin(half / inner)
    blocks, gap = [], 0.004

    def ring(r0, r1, stones, depth, key):
        for k in range(stones):
            a0, a1 = (-lean + 2 * lean * (k + e) / stones for e in (0, 1))
            tall = key if k == stones // 2 else 0
            pts = [(r0 * math.sin(a), middle + r0 * math.cos(a)) for a in np.linspace(a0 + gap / r0, a1 - gap / r0, 4)]
            pts += [((r1 + tall) * math.sin(a), middle + (r1 + tall) * math.cos(a)) for a in np.linspace(a1 - gap / r1, a0 + gap / r1, 4)]
            blocks.append((pts, depth + tall * 0.5))
        # jambs, the top stone cut to the arch's slant
        x0, x1 = r0 * math.sin(lean), r1 * math.sin(lean)
        z0, z1 = middle + r0 * math.cos(lean), middle + r1 * math.cos(lean)
        rows = [foot, 0.36, 0.71, 1.04, 1.40, 1.68]
        for side in (-1, 1):
            for i, z in enumerate(rows):
                last = i == len(rows) - 1
                top = (z0 - gap, z1 - gap) if last else (rows[i + 1] - gap,) * 2
                blocks.append(([(side * x0, z + gap), (side * x1, z + gap), (side * x1, top[1]), (side * x0, top[0])], depth))

    ring(inner, inner + 0.10, 9, 0.215, 0.0)
    ring(inner + 0.10, inner + 0.29, 11, 0.150, 0.05)
    o = _stones("surround", blocks)
    o.matrix_world = Matrix.Translation((DOOR, WALL, 0))
    step = _stones("step", [([(-1.16, 0.0), (0.10, 0.0), (0.10, 0.03), (-1.16, 0.03)], 0.44), ([(0.105, 0.0), (1.16, 0.0), (1.16, 0.03), (0.105, 0.03)], 0.44)], "#a89c86")
    step.matrix_world = Matrix.Translation((DOOR, WALL, 0))
    bpy.context.view_layer.update()
    merge([o, step], "door_surround")


# ── the lectern ────────────────────────────────────────────────────────────
def _plank(lo, hi, m, place, soft=0.004):
    o = block("plank", lo, hi, m)
    modify(o, "worn", "BEVEL", width=soft, segments=2)
    o.matrix_world = place
    return o


def _spread(place):
    """An open book: the two pages of the Book of Hours leaf over two swelling blocks of leaves."""
    w, h, n, out = 0.225, 0.325, 26, []

    def rise(q, side):  # from the fold to the fore edge
        full = 0.034 if side < 0 else 0.027
        return 0.012 + full * (1 - math.exp(-9 * q)) * (1 - 0.30 * q * q) + 0.002

    paper, edge = written(HOURS, AGED, 1.25), mat("pages", "#d2c196")
    for side, part in ((-1, (0.034, 0.034, 0.487, 0.972)), (1, (0.506, 0.034, 0.966, 0.972))):
        def top(u, v):
            q = 1 - u if side < 0 else u
            return side * q * w, (v - 0.5) * h, rise(q, side) + 0.0015 * math.sin(7 * v + 4 * q)

        o, ids = grid("page", n, 12, top, cut_from(part))
        o.data.materials.append(paper)
        out.append(o)
        rim = [ids[i, 0] for i in range(n + 1)] + [ids[n if side > 0 else 0, j] for j in range(13)] + [ids[i, 12] for i in range(n + 1)]
        co = [o.data.vertices[k].co.copy() for k in rim]
        runs = (co[:n + 1], co[n + 1:n + 14], co[n + 14:])
        me, bm = bpy.data.meshes.new("leaves"), bmesh.new()
        for run in runs:
            pairs = [(bm.verts.new(p), bm.verts.new((p.x * 0.985, p.y * 0.99, 0.010))) for p in run]
            for (a, b), (c, d) in zip(pairs, pairs[1:]):
                bm.faces.new((a, b, d, c))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for f in bm.faces:
            f.normal_update()
            if f.normal.dot(f.calc_center_median() - Vector((side * w / 2, 0, f.calc_center_median().z))) < 0:
                f.normal_flip()
        bm.to_mesh(me)
        bm.free()
        out.append(link("leaves", me, edge))
        lo, hi = sorted((side * 0.004, side * (w + 0.009)))
        out.append(_plank((lo, -h / 2 - 0.008, 0.0), (hi, h / 2 + 0.008, 0.010), mat("leather", "#5a2418"), Matrix.Identity(4), 0.002))
    out.append(_plank((-0.012, -h / 2 - 0.006, -0.002), (0.012, h / 2 + 0.006, 0.006), mat("leather", "#5a2418"), Matrix.Identity(4), 0.002))
    for o in out:
        o.matrix_world = place @ o.matrix_world
    return out


def lectern(at, yaw):
    oak, dark = mat(*OAK), mat(*DARK)
    place = turned(at, yaw)
    out = []
    foot = lathe("foot", [(0.0, 0.0), (0.245, 0.0), (0.245, 0.055), (0.225, 0.075), (0.185, 0.080), (0.185, 0.125), (0.165, 0.150), (0.090, 0.160)], 8, oak)
    foot.data.set_sharp_from_angle(angle=math.radians(20))
    post = lathe("post", [(0.090, 0.158), (0.092, 0.185), (0.070, 0.200), (0.050, 0.215), (0.062, 0.235), (0.050, 0.255), (0.043, 0.30), (0.052, 0.42), (0.060, 0.50), (0.052, 0.58),
                          (0.040, 0.68), (0.040, 0.70), (0.066, 0.715), (0.072, 0.735), (0.066, 0.755), (0.042, 0.77), (0.042, 0.84), (0.058, 0.90), (0.085, 0.95), (0.110, 0.965), (0.110, 0.99)], 28, oak)
    out += [foot, post]
    slope = Matrix.Translation((0, 0, 1.06)) @ Matrix.Rotation(math.radians(34), 4, "X")
    out.append(_plank((-0.31, -0.215, -0.012), (0.31, 0.215, 0.012), dark, slope))
    out.append(_plank((-0.33, -0.250, -0.022), (0.33, -0.212, 0.050), dark, slope, 0.007))  # the ledge the book rests on
    out.append(_plank((-0.325, 0.212, -0.020), (0.325, 0.240, 0.020), dark, slope, 0.007))
    for x in (-0.20, 0.20):  # cheeks under the slope
        me, bm = bpy.data.meshes.new("cheek"), bmesh.new()
        line = [(-0.165, 0.935), (0.165, 0.955), (0.180, 1.155)]
        a, b = ([bm.verts.new((x + s, y, z)) for y, z in line] for s in (-0.012, 0.012))
        bm.faces.new(a)
        bm.faces.new(b[::-1])
        for i in range(3):
            bm.faces.new((a[i], b[i], b[(i + 1) % 3], a[(i + 1) % 3]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        out.append(link("cheek", me, oak))
    out.append(_plank((-0.22, -0.16, 0.935), (0.22, 0.16, 0.965), oak, Matrix.Identity(4)))
    out += _spread(slope @ Matrix.Translation((0.006, -0.032, 0.014)) @ Matrix.Rotation(0.02, 4, "Z"))
    for o in out:
        o.matrix_world = place @ o.matrix_world
    bpy.context.view_layer.update()
    merge(out, "lectern")


# ── scrolls ────────────────────────────────────────────────────────────────
def scroll(length, radius, seed, colour="#d8c69a"):
    """A rolled sheet standing on end, its loose edge lifting off the roll."""
    r = random.Random(seed)
    turns, n, skew = r.uniform(2.1, 2.7), 54, r.uniform(-0.05, 0.05)

    def at(u, v):
        a = 2 * math.pi * turns * u
        k = radius * (0.60 + 0.40 * u) * (1 + 0.10 * max(0, u - 0.9) / 0.1)
        slip = length * skew * u  # wound a little out of true
        return k * math.cos(a), k * math.sin(a), v * length + slip * (1 if v > 0 else 0.6)

    o, _ = grid("scroll", n, 6, at)
    o.data.materials.append(mat("paper", colour))
    modify(o, "thick", "SOLIDIFY", thickness=0.0014, offset=0)
    out = [o]
    if r.random() < 0.6:
        band = lathe("tie", [(radius * 1.06, -0.007), (radius * 1.10, 0.0), (radius * 1.06, 0.007)], 24, mat("cloth", "#7a2e28"))
        band.matrix_world = Matrix.Translation((0, 0, length * r.uniform(0.62, 0.8)))
        out.append(band)
    return out


def pot(at):
    put(polyhaven("planter_pot_clay"), "pot_scan", at, 0.6, height=0.56, stretch=(0.66, 0.66, 1))
    out, r = [OBJ.pop("pot_scan")], random.Random(9)
    for k in range(9):
        a = 2 * math.pi * k / 7 if k < 7 else 3.1 * k
        away = 0.045 if k < 7 else 0.012
        lean = r.uniform(0.09, 0.115) if k < 7 else 0.03
        length, radius = r.uniform(0.62, 0.92), r.uniform(0.022, 0.034)
        tip = Matrix.Translation(Vector(at) + Vector((away * math.cos(a), away * math.sin(a), 0.05))) @ Matrix.Rotation(lean, 4, Vector((-math.sin(a), math.cos(a), 0)))
        for o in scroll(length, radius, k, r.choice(("#d8c69a", "#cdb988", "#dccba0"))):
            o.matrix_world = tip @ Matrix.Rotation(r.uniform(0, 6), 4, "Z") @ o.matrix_world
            out.append(o)
    bpy.context.view_layer.update()
    merge(out, "pot")


# ── the bench and the light over the lectern ───────────────────────────────
def bench(at, yaw):
    oak, dark, place = mat(*OAK), mat(*DARK), turned(at, yaw)
    out = [_plank((-0.66, -0.165, 0.415), (0.66, 0.165, 0.455), dark, Matrix.Identity(4), 0.008), _plank((-0.52, -0.018, 0.13), (0.52, 0.018, 0.20), dark, Matrix.Identity(4))]
    for x in (-0.50, 0.50):
        out.append(_plank((x - 0.022, -0.135, 0.0), (x + 0.022, 0.135, 0.417), oak, Matrix.Identity(4), 0.006))
        out.append(_plank((x - 0.030, -0.165, 0.0), (x + 0.030, 0.165, 0.045), oak, Matrix.Identity(4), 0.006))
    out += [lying("gotha", (-0.36, 0.0, 0.456), 0.12, 0.23, 0.31, 0.06), lying("gospel", (-0.35, 0.005, 0.517), -0.17, 0.20, 0.27, 0.045)]
    roll = scroll(0.42, 0.028, 31)
    for o in roll:
        o.matrix_world = Matrix.Translation((0.02, 0.06, 0.488)) @ Matrix.Rotation(0.2, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "Y") @ o.matrix_world
    out += roll
    for o in out:
        o.matrix_world = place @ o.matrix_world
    bpy.context.view_layer.update()
    merge(out, "bench")


def sconce(x, z):
    """An iron arm on the wall with a pan, and one more of the tall candles in it."""
    iron = mat(*IRON)
    plate = _plank((-0.028, 0.0, -0.10), (0.028, 0.008, 0.10), iron, Matrix.Translation((x, WALL, z)), 0.003)
    curve = bpy.data.curves.new("arm", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution, curve.resolution_u = "3D", 0.0075, 2, 10
    s = curve.splines.new("BEZIER")
    s.bezier_points.add(2)
    for p, at in zip(s.bezier_points, ((x, WALL, z - 0.06), (x, WALL + 0.12, z - 0.085), (x, WALL + 0.20, z + 0.02))):
        p.co = at
        p.handle_left_type = p.handle_right_type = "AUTO"
    arm = bpy.data.objects.new("arm", curve)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(arm.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(arm, do_unlink=True)
    me.materials.clear()
    pan = lathe("pan", [(0.058, 0.014), (0.062, 0.018), (0.064, 0.012), (0.050, 0.0), (0.012, -0.006), (0.0, -0.006)], 28, iron)
    dish = lathe("dish", [(0.058, 0.014), (0.045, 0.004), (0.0, 0.003)], 28, iron)
    for o in (pan, dish):
        o.matrix_world = Matrix.Translation((x, WALL + 0.20, z + 0.018))
    bpy.context.view_layer.update()
    merge([plate, link("arm", me, iron), pan, dish], "sconce")
    tall = OBJ["tall_candle"]
    new = again("tall_candle", (x, WALL + 0.20, z + 0.021), 1.1, 0.62, "wall_candle")
    FLAMES["wall_candle"] = new.matrix_world @ tall.matrix_world.inverted() @ FLAMES["tall_candle"]


# ── on the floor ───────────────────────────────────────────────────────────
KNOTS = (150, 278)  # the runner's pattern, in knots


def _pattern():
    """A runner's drawing, one pixel to a knot and then enlarged: a field of stepped lozenges in
    madder, indigo, ochre and undyed wool, inside a border of teeth."""
    w, h = KNOTS
    red, blue, wool, gold, dark = (np.array(c) for c in ((0.125, 0.021, 0.017), (0.022, 0.034, 0.054), (0.25, 0.185, 0.115), (0.185, 0.095, 0.030), (0.026, 0.017, 0.014)))
    y, x = np.mgrid[0:h, 0:w]
    out = np.empty((h, w, 3))
    out[:] = red
    cx = w // 2
    for k, row in enumerate(range(13, h, 42)):
        for col in range(cx - 88, cx + 89, 44) if k % 2 == 0 else range(cx - 66, cx + 67, 44):
            d = (abs(x - col) // 2 + abs(y - row) // 2)
            inner, outer = (blue, gold) if (k + (col - cx) // 22) % 3 else (dark, wool)
            for reach, colour in ((10, outer), (9, inner), (7, red), (6, gold), (5, inner), (3, outer), (2, red), (0, wool)):
                out[d <= reach] = colour
    small = (abs((x - cx) % 22 - 11) + abs((y - 13) % 14 - 7)) <= 1
    out[small & (out == red).all(2)] = wool
    edge = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y))
    run = np.where(np.minimum(x, w - 1 - x) < np.minimum(y, h - 1 - y), y, x)
    out[edge < 17] = blue
    out[(edge < 15) & (edge > 3)] = wool
    tooth = abs(run % 12 - 6)
    out[(edge > 3) & (edge < 15) & (edge - 4 > tooth * 1.6)] = red
    out[(edge > 6) & (edge < 12) & (run % 12 < 2)] = blue
    out[(edge == 2) | (edge == 16)] = gold
    r = np.random.default_rng(4)
    out *= 1 + r.normal(0, 0.07, (h, 1, 1)) + r.normal(0, 0.05, (h, w, 1))  # no two rows took the dye alike
    big = np.ones((h * 8, w * 8, 4), np.float32)
    big[..., :3] = np.clip(np.repeat(np.repeat(out, 8, 0), 8, 1), 0, 1)
    img = bpy.data.images.new("runner", w * 8, h * 8, float_buffer=True)
    img.colorspace_settings.name = "Linear Rec.709"
    img.pixels.foreach_set(big.ravel())
    img.pack()
    return img


def _woollen(b):
    pile, rows = b.noise(280, 3), b.n("TexWave", {"Vector": b.n("UVMap", uv_map="photo").outputs[0], "Scale": 44.0, "Distortion": 0.6}, bands_direction="Y").outputs["Fac"]
    b.link(b.mul(b.laid(_pattern()), b.ramp(pile, (0.3, 0.62), (0.7, 1.12)), b.ramp(rows, (0.0, 0.86), (1.0, 1.06)), b.ramp(b.noise(1.8, 6), (0.35, 0.60), (0.7, 1.2)), b.grime(0.03, 0.2, 0.9)), "Base Color")
    b.set(Roughness=1, Sheen_Weight=0.25)
    b.bump(b.add(pile, b.scale(rows, 0.7)), 0.0022, 0.8)


def runner(at, yaw):
    """The runner by the door. One corner has been kicked over, and a low fold runs across it."""
    w, h, thick, bend = 1.00, 1.86, 0.007, 0.024
    line, into = Vector((0.235, 0.62)), Vector((0.80, 0.60)).normalized()  # the crease, and the way to the corner that turned

    def place(u, v):
        x, y = (u - 0.5) * w, (v - 0.5) * h
        x += 0.006 * math.sin(4.1 * y + 1) + 0.003 * math.sin(11 * y)  # never quite straight
        z = 0.003 + 0.0025 * (1 + math.sin(5 * x + 3 * y))
        fold = math.exp(-(((y + 0.36 + 0.16 * x) / 0.055) ** 2)) * (0.55 + 0.45 * math.sin(2.6 * x + 0.8))
        z += 0.030 * fold
        far = (Vector((x, y)) - line).dot(into)
        if far > 0:  # round a loose bend and back over itself
            a = min(far / bend, math.pi)
            over = max(0.0, far - math.pi * bend)
            shift = bend * math.sin(a) - over
            rise = bend * (1 - math.cos(a)) - over * (0.16 - 0.22 * over) + 0.004 * math.sin(26 * over + 9 * x)
            x, y = x + (shift - far) * into.x, y + (shift - far) * into.y
            z += max(rise, 0.012) if over else rise
        return x, y, z

    o, _ = grid("runner", 74, 138, place, lambda u, v: (u, v))
    o.data.materials.append(once("runner", _woollen))
    modify(o, "thick", "SOLIDIFY", thickness=thick, offset=1)
    r, tufts = random.Random(8), []
    for end in (0.0, 1.0):  # the warps' ends, knotted
        k = 0
        while (u := 0.012 + k * 0.0150) < 0.99:
            k += 1
            base, inner = Vector(place(u, end)), Vector(place(u, 0.02 if end == 0 else 0.98))
            way = (base - inner).normalized()
            side = Vector((-way.y, way.x, 0)).normalized()
            long, sway = r.uniform(0.040, 0.062), r.gauss(0, 0.22)
            me, bm = bpy.data.meshes.new("tuft"), bmesh.new()
            row = None
            for s, half in ((0, 0.0052), (0.16, 0.0030), (0.24, 0.0044), (0.34, 0.0026), (0.7, 0.0050), (1.0, 0.0068)):
                p = base + (way + side * sway * s) * long * s
                p.z = max(0.004, base.z + 0.004 - (0.0 if base.z > 0.02 else 0.004 * s)) + (0.0035 if s == 0.24 else 0)
                two = bm.verts.new(p - side * half), bm.verts.new(p + side * half)
                if row:
                    f = bm.faces.new((row[0], two[0], two[1], row[1]))
                    f.normal_update()
                    if f.normal.z < 0:
                        f.normal_flip()
                row = two
            bm.to_mesh(me)
            bm.free()
            tufts.append(link("tuft", me, mat("cloth", "#8f7c58")))
    m = merge([o, *tufts], "runner")
    m.matrix_world = turned(at, yaw)
    bpy.context.view_layer.update()


def chart(at, yaw):
    """The sea chart, still wanting to roll up at both ends, held at one corner by three books."""
    w, h = 1.22, 0.70

    def place(u, v):
        x, y, z = (u - 0.5) * w, (v - 0.5) * h, 0.003
        z += 0.004 * (1 + math.sin(6 * x + 2.2 * y)) * (1 - math.exp(-(((x + 0.42) / 0.2) ** 2) - ((y - 0.20) / 0.2) ** 2))
        for end, bend, start in ((1, 0.040, 0.36), (-1, 0.085, 0.52)):
            far = end * x - start - (0.05 * y if end > 0 else 0.10 * (y + 0.2))
            if far > 0:
                a = far / (bend * (1 - 0.05 * min(far / bend, 6) / 6))
                k = bend * (1 - 0.035 * a)
                x += end * (k * math.sin(a) - far)
                z += k * (1 - math.cos(a)) + 0.0008 * a
        return x, y, z + 0.010 * max(0, abs(v - 0.5) * 2 - 0.86) / 0.14 * (0.5 + 0.5 * math.sin(9 * u))

    o, _ = grid("chart", 96, 20, place, cut_from((0.206, 0.275, 0.735, 0.915)))
    o.data.materials.append(written(CHART, (1.0, 0.90, 0.72), 1.2))
    modify(o, "thick", "SOLIDIFY", thickness=0.0016, offset=1)
    books = [lying("gotha", (-0.40, 0.17, 0.0065), 0.30, 0.23, 0.31, 0.058), lying("gospel", (-0.41, 0.165, 0.0655), 0.02, 0.21, 0.28, 0.046), lying("gotha", (-0.385, 0.18, 0.1125), 0.52, 0.16, 0.22, 0.034)]
    m = merge([o, *books], "chart")
    m.matrix_world = turned(at, yaw)
    leaf = sheet("chart_note", os.path.join(MUSEUM, "2022.134.a.jpg"), (0.075, 0.055, 0.905, 0.925), (0.17, 0.24), (at[0] + 0.72, at[1] + 0.52, 0.003), 0.9, (0.02, 0.0, 0.03, 0.006), 14)
    bpy.context.view_layer.update()
    merge([m, leaf], "chart")


def front():
    door()
    lectern((1.98, -5.72, 0.0), math.radians(158))
    pot((-0.80, -6.22, 0.0))
    bench((-2.42, -6.36, 0.0), 0.03)
    sconce(1.98, 1.62)
    runner((0.52, -5.02, 0.001), 0.05)
    chart((-1.72, -4.86, 0.001), 0.34)
