"""The ribbed vault over the whole room, its bosses and its corbels (STACKS-41).

Four bays meet at the one column. Every surface here is a single sheet that faces into the room, so a
viewer outside looks straight through it.

A bay is a groin vault: two pointed tunnels crossing, and at any place the higher one shows. Both use
one profile, `arch`, stretched to the bay's length and width, so the groins run dead straight across
its corners and the diagonal ribs lie on them.
"""
import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.noise import noise

from kit import MUSEUM, OBJ, drop, lathe, link, mat, merge, once, photo

SPRING, RISE = 1.8, 2.05  # where the ribs leave the column's capital, and how far above it the ridge runs
# the bays' edges; the outer ones lie 30 mm inside the walls, so no gap opens between wall and vault
XS, YS = (-3.33, -1.40, 2.53), (0.16, -2.05, -6.63)
STEEP = 1.45  # the profile's height over its half width: over 1, it comes to a point
_ROUND = (STEEP * STEEP + 1) / 2  # the radius of its two arcs, in half widths
_TOP = math.acos((_ROUND - 1) / _ROUND)  # the angle each arc turns through, from the springing to the point
N = 14  # squares from a bay's middle to its edge

# a rib's section: (across, below the vault), in metres, one side of it
SIDE = ((0.100, -0.03), (0.100, 0.045), (0.078, 0.062), (0.062, 0.070), (0.062, 0.095), (0.038, 0.112), (0.030, 0.138), (0.014, 0.152))
SECTION = SIDE + ((0.0, 0.156),) + tuple((-a, d) for a, d in reversed(SIDE))


def arch(q):
    """(across, up) at a share `q` of the way from the springing to the point: across falls from 1 to 0
    and up rises from 0 to 1, in even steps of the arc."""
    a = q * _TOP
    return _ROUND * math.cos(a) - (_ROUND - 1), _ROUND * math.sin(a) / STEEP


def _bays():
    for x0, x1 in zip(XS, XS[1:]):
        for y1, y0 in zip(YS, YS[1:]):
            yield Vector(((x0 + x1) / 2, (y0 + y1) / 2, 0)), (x1 - x0) / 2, (y1 - y0) / 2


def _painted(b):
    """Old limewash, cracked and smoked, with the border of a painted page worn thin along the ribs."""
    n, fine = b.noise(1.1, 8, 0.68), b.noise(34, 6, 0.7)
    wash = b.mix(b.ramp(n, (0.36, 0.0), (0.66, 1.0)), (0.40, 0.325, 0.225), (0.205, 0.155, 0.10))
    s = b.n("SeparateXYZ", {"Vector": b.n("UVMap", uv_map="photo").outputs[0]}).outputs
    along, across = b.n("Math", {0: s["X"], 1: 1.0}, operation="PINGPONG").outputs[0], s["Y"]
    at = b.n("CombineXYZ", {"X": b.add(b.scale(along, 0.452), 0.512), "Y": b.add(b.scale(across, 0.157), 0.030)}).outputs[0]
    page = b.n("TexImage", {"Vector": at}, image=photo(os.path.join(MUSEUM, "2006.12.a.jpg"))).outputs["Color"]
    depth = b.n("SeparateColor", {"Color": page}, mode="HSV").outputs["Green"]  # how strong a colour is: bare parchment has little
    inside = b.math("MULTIPLY", b.ramp(across, (0.0, 0.0), (0.06, 1.0)), b.ramp(across, (0.94, 1.0), (1.0, 0.0)))
    worn = b.ramp(b.noise(3.2, 7, 0.75), (0.40, 0.95), (0.62, 0.12))
    paint = b.math("MULTIPLY", b.math("MULTIPLY", b.ramp(depth, (0.24, 0.0), (0.42, 1.0)), inside), b.scale(worn, 0.70))
    crack = b.n("TexVoronoi", {"Vector": b.n("VectorMath", {0: b.co, 1: b.n("TexNoise", {"Vector": b.co, "Scale": 3.0}).outputs["Color"]}, operation="ADD").outputs[0],
                               "Scale": 1.3}, feature="DISTANCE_TO_EDGE").outputs["Distance"]
    # only here and there does one run on for long
    crack = b.math("MAXIMUM", b.ramp(crack, (0.0, 0.62), (0.0035, 1.0)), b.ramp(b.noise(0.9, 3), (0.50, 1.0), (0.60, 0.0)))
    b.link(b.mul(b.mix(paint, wash, b.times(page, (0.62, 0.52, 0.38))), b.ramp(fine, (0.3, 0.84), (0.7, 1.12)), crack, b.grime(0.16, 0.3, 0.9)), "Base Color")
    b.set(Roughness=0.95)
    b.bump(b.add(b.scale(b.noise(5, 6, 0.6), 1.4), b.scale(fine, 0.35), b.scale(crack, 0.5)), 0.012, 0.8)


def _webs():
    """The plastered sheets between the ribs. `photo` lays the painted band out along each groin."""
    me, bm = bpy.data.meshes.new("vault_ceiling"), bmesh.new()
    uv = bm.loops.layers.uv.new("photo")
    steps = [arch(1 - abs(k) / N) for k in range(-N, N + 1)]
    for mid, a, b in _bays():
        # one groin from the middle down to its corner, and how far along it each step lies
        groin = [Vector((s[0] * a, s[0] * b, RISE * s[1])) for s in steps[N:]]
        far = [0.0]
        for p, q in zip(groin, groin[1:]):
            far.append(far[-1] + (q - p).length)

        def band(x, y, i, j):
            """Where a corner lies on the painted band: along the groin, and out from it."""
            k = min(abs(i - N), abs(j - N))
            way = (groin[min(k + 1, N)] - groin[max(k - 1, 0)]).normalized()
            off = Vector((abs(x), abs(y), RISE * max(steps[i][1], steps[j][1]))) - groin[k]
            along = off.dot(way)
            return (far[k] + along) / 1.15, ((off - way * along).length - 0.115) / 0.32

        def corner(i, j):
            x, y = math.copysign(steps[i][0], i - N) * a, math.copysign(steps[j][0], j - N) * b
            z = SPRING + RISE * max(steps[i][1], steps[j][1])
            z += 0.012 * noise(Vector((mid.x + x, mid.y + y, 0)) * 1.7)  # laid by hand
            return bm.verts.new((mid.x + x, mid.y + y, z)), band(x, y, i, j)

        v = {(i, j): corner(i, j) for i in range(2 * N + 1) for j in range(2 * N + 1)}
        for i in range(2 * N):
            for j in range(2 * N):
                p, q, r, s = v[i, j], v[i + 1, j], v[i + 1, j + 1], v[i, j + 1]
                # cut each square along its own corner's groin; both faces look down
                for f in (((p, r, q), (p, s, r)) if (i < N) == (j < N) else ((p, s, q), (q, s, r))):
                    for l, c in zip(bm.faces.new([c[0] for c in f]).loops, f):
                        l[uv].uv = c[1]
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(24))
    OBJ["vault_ceiling"] = link("vault_ceiling", me, once("vault_painted", _painted))


def _rib(bm, tint, shift, r, foot, point, scale=1.0, top=0.995):
    """Half an arch, from the springing over `foot` to the point over `point`, cut into stones."""
    out = Vector((foot[0] - point[0], foot[1] - point[1], 0))
    half, out = out.length, out.normalized()
    side = Vector((-out.y, out.x, 0))

    def ring(q):
        (x0, z0), (x, z), (x1, z1) = arch(max(q - 0.01, 0)), arch(q), arch(min(q + 0.01, 1))
        t = (out * (x1 - x0) * half + Vector((0, 0, (z1 - z0) * RISE))).normalized()
        down = t.cross(side)  # square to the rib, into the room
        if down.dot(-out) < 0:
            down = -down
        at = Vector((point[0], point[1], SPRING + RISE * z)) + out * x * half
        return [bm.verts.new(at + side * u * scale + down * d * scale) for u, d in SECTION]

    stones = max(5, round(half * 1.35 / 0.25))
    cuts = [0.0] + [(k + r.uniform(-0.12, 0.12)) / stones for k in range(1, stones)] + [top]
    for q0, q1 in zip(cuts, cuts[1:]):
        look = r.uniform(0.80, 1.10), Vector([r.uniform(0, 9) for _ in range(3)])
        rows = [ring(q0 + (q1 - q0) * s) for s in (0.008, 0.35, 0.65, 0.992)]
        for one, two in zip(rows, rows[1:]):
            for k in range(len(SECTION) - 1):
                f = bm.faces.new((one[k], one[k + 1], two[k + 1], two[k]))
                f[tint], f[shift] = look


def _ribs():
    r = random.Random(12)
    me, bm = bpy.data.meshes.new("vault_ribs"), bmesh.new()
    tint, shift = bm.faces.layers.float.new("tint"), bm.faces.layers.float_vector.new("shift")
    for mid, a, b in _bays():
        for sx in (-1, 1):
            for sy in (-1, 1):
                _rib(bm, tint, shift, r, (mid.x + sx * a, mid.y + sy * b), mid, 0.92)
    for y in YS:
        for x0, x1 in zip(XS, XS[1:]):
            for x in (x0, x1):
                _rib(bm, tint, shift, r, (x, y), ((x0 + x1) / 2, y), 1.12 if y == YS[1] else 0.8, top=1.0)
    for x in XS:
        for y0, y1 in zip(YS, YS[1:]):
            for y in (y0, y1):
                _rib(bm, tint, shift, r, (x, y), (x, (y0 + y1) / 2), 1.12 if x == XS[1] else 0.8, top=1.0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    middle = Vector((-0.4, -3.2, 0.5))
    for f in bm.faces:  # an open sheet has no inside to go by
        f.normal_update()
    _face_in(bm, middle)
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(35))
    ribs = [link("ribs", me, mat("stone", "#d2c8b2"))]
    for k, (mid, _, _) in enumerate(_bays()):  # a carved rose where the ribs cross
        petals = [(0.150, 0.075), (0.156, 0.045), (0.140, 0.016), (0.100, 0.004), (0.068, 0.014), (0.056, 0.004), (0.030, -0.012), (0.0, -0.016)]
        o = lathe("boss", petals, 48, mat("stone", "#d2c8b2"), lambda a, i: 1 + (0.13 * abs(math.cos(4 * a)) - 0.09 if i < 4 else 0.10 * abs(math.sin(3 * a)) - 0.05))
        o.matrix_world = Matrix.Translation((mid.x, mid.y, SPRING + RISE - 0.175)) @ Matrix.Rotation(0.3 + k, 4, "Z")
        ribs.append(o)
    merge(ribs, "vault_ribs")


def _face_in(bm, middle):
    """Turn each connected strip so its faces look below the vault."""
    left = set(bm.faces)
    while left:
        seed = left.pop()
        strip, todo = [seed], [seed]
        while todo:
            for e in todo.pop().edges:
                for f in e.link_faces:
                    if f in left:
                        left.remove(f)
                        strip.append(f)
                        todo.append(f)
        if sum((middle - f.calc_center_median()).dot(f.normal) * f.calc_area() for f in strip) < 0:
            bmesh.ops.reverse_faces(bm, faces=strip)


def _corbels():
    """The drawn corbel again, wherever ribs land on a wall or in a corner with nothing under them."""
    src, out = OBJ["back_corbel"], []
    home = Matrix.Translation((1.40, -0.13, 0))
    for (x, y), yaw in (((-3.3, 0.13), 45), ((2.5, 0.13), -45), ((-1.40, -6.60), 180), ((-3.3, -6.6), 135), ((2.5, -6.6), -135)):
        o = src.copy()
        o.data = src.data.copy()
        bpy.context.scene.collection.objects.link(o)
        turn = Matrix.Rotation(math.radians(yaw), 4, "Z")
        o.matrix_world = Matrix.Translation(Vector((x, y, 0)) + turn @ Vector((0, 0.07 if yaw % 90 else 0, 0))) @ turn @ home @ src.matrix_world
        out.append(o)
    bpy.context.view_layer.update()
    merge(out, "corner_corbels")


def vault():
    for name in ("vault_ceiling", "vault_ribs"):
        if name in OBJ:
            drop(OBJ.pop(name))
    _webs()
    _ribs()
    _corbels()
