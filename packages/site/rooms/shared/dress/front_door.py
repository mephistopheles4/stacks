"""STACKS-76: what stands on the reading corner's front wall: a six-panel door in its casing with a small
rug before it, a longcase clock on its left, and a coat stand with a hat, a scarf and an umbrella stand on
its right, as the owner picked them ("Clock and coat stand").

Everything is built here in metres (x along the wall, y out of it, z up) but the clock, which is Poly
Haven's Vintage Grandfather Clock 01 (James Ray Cock, Yann Kervran, CC0). The wood is Poly Haven's
American Walnut Veneer (Jenelle van Heerden, CC0).

    g["dress_front_wall"](scene, wall_y)

The roots it makes are `front_door`, `front_mat`, `front_clock`, `front_coats` and `front_umbrellas`.
"""
import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

from room_paths import INPUTS  # noqa: E402  (build_room.py puts rooms/shared on sys.path)

M = 3.11
PI = math.pi
CLOCK = "vintage_grandfather_clock_01"
# the mantel clock's hands are one mesh with its case and stand at three o'clock, so this clock shows three
HOUR, MINUTE = 3, 0

_scene = None
_wall_y = 0.0
_mat = {}
_random = random.Random(5)


# ── materials ──
def _pbr(name, colour, rough, metal=0.0, coat=0.0, sheen=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*colour, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    p.inputs["Coat Weight"].default_value = coat
    p.inputs["Sheen Weight"].default_value = sheen
    return m


def _times(nt, a, tint, factor=1.0):
    """A colour socket times a tint (a colour, or another socket); returns the product's socket."""
    x = nt.nodes.new("ShaderNodeMix")
    x.data_type, x.blend_type, x.clamp_result = "RGBA", "MULTIPLY", False
    x.inputs["Factor"].default_value = factor
    nt.links.new(a, x.inputs["A"])
    if isinstance(tint, tuple):
        x.inputs["B"].default_value = (*tint, 1)
    else:
        nt.links.new(tint, x.inputs["B"])
    return x.outputs["Result"]


def _wood(name, tint, rough):
    m = _pbr(name, (1, 1, 1), rough)
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    p.inputs["Specular IOR Level"].default_value = 0.22  # the chandelier's hot spots stood on the frieze
    uv = nt.nodes.new("ShaderNodeUVMap")
    uv.uv_map = "UVMap"
    scale = nt.nodes.new("ShaderNodeMapping")
    scale.inputs["Scale"].default_value = (1.1, 1.1, 1)
    photo = nt.nodes.new("ShaderNodeTexImage")
    photo.image = bpy.data.images.load(
        os.path.join(INPUTS, "polyhaven", "american_walnut_veneer", "diff.jpg"), check_existing=True)
    deep = nt.nodes.new("ShaderNodeGamma")
    deep.inputs[1].default_value = 2.4
    corners = nt.nodes.new("ShaderNodeAmbientOcclusion")
    corners.inputs["Distance"].default_value = 0.06
    corners.only_local = True
    nt.links.new(uv.outputs[0], scale.inputs[0])
    nt.links.new(scale.outputs[0], photo.inputs[0])
    nt.links.new(photo.outputs[0], deep.inputs[0])
    tinted = _times(nt, deep.outputs[0], tint)
    nt.links.new(_times(nt, tinted, corners.outputs["Color"], 0.7), p.inputs["Base Color"])
    return m


def _materials():
    _mat.update(
        wood=_wood("door_wood", (1.95, 0.86, 0.47), 0.60),
        stand=_wood("stand_wood", (0.55, 0.24, 0.13), 0.34),
        brass=_pbr("door_brass", (0.62, 0.44, 0.2), 0.28, 1),
        gap=_pbr("door_gap", (0.004, 0.003, 0.002), 0.9),
        felt=_pbr("hat_felt", (0.006, 0.0055, 0.006), 0.9, sheen=0.08),
        band=_pbr("hat_band", (0.05, 0.006, 0.008), 0.6),
        silk=_pbr("umbrella_silk", (0.010, 0.012, 0.016), 0.55, sheen=0.3),
        scarf=_pbr("scarf_wool", (0.055, 0.008, 0.009), 0.95, sheen=0.12),
        glaze=_pbr("pot_glaze", (0.018, 0.05, 0.035), 0.16, coat=0.6),
    )


# ── mesh tools ──
def _root(name, x=0.0, y=0.0, yaw=0.0):
    """x in scene units along the wall, y in metres out of it."""
    e = bpy.data.objects.new(name, None)
    _scene.collection.objects.link(e)
    e.scale = (M, M, M)
    e.location = (x, _wall_y + y * M, 0)
    e.rotation_euler.z = yaw
    return e


def _object(name, bm, mat, root, bevel=0.0, smooth=35):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    _scene.collection.objects.link(o)
    me.materials.append(mat)
    o.parent = root
    if bevel:
        b = o.modifiers.new("bevel", "BEVEL")
        b.width, b.segments, b.limit_method, b.angle_limit = bevel, 2, "ANGLE", 0.6
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(smooth))
    return o


def _board(name, x, y, z, grain, mat, root, bevel=0.0025):
    """A plank between two corners, its grain along `grain`."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    bmesh.ops.create_cube(bm, size=1)
    s = (_random.random() * 3, _random.random() * 3)
    for v in bm.verts:
        v.co = Vector((x[v.co.x > 0], y[v.co.y > 0], z[v.co.z > 0]))
    for f in bm.faces:
        for l in f.loops:
            c = l.vert.co
            a, b = (c.z, c.x) if grain == "z" else (c.x, c.z)
            l[uv].uv = (a + s[0], b + c.y + s[1])
    return _object(name, bm, mat, root, bevel)


def _moulding(name, rows, mat, root, cap=None, closed=True, grains="xzxz"):
    """Skins rows of points, a mitred moulding: each segment's grain runs along its own member."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    vs = [[bm.verts.new(p) for p in r] for r in rows]
    n = len(rows[0])
    s = (_random.random() * 3, _random.random() * 3)
    run = 0.0
    for i in range(len(vs) - 1):
        step = (Vector(rows[i][0]) - Vector(rows[i + 1][0])).length
        for k in range(n if closed else n - 1):
            q = (k + 1) % n
            f = bm.faces.new((vs[i][k], vs[i][q], vs[i + 1][q], vs[i + 1][k]))
            along = "xyz".index(grains[k % len(grains)])
            for l in f.loops:
                across = s[1] + k * 0.31 + run + (0 if l.vert in vs[i] else step)
                l[uv].uv = (l.vert.co[along] + s[0], across)
        run += step
    if cap:
        for l in bm.faces.new(vs[-1]).loops:
            c = l.vert.co
            l[uv].uv = (c.z + s[1], c.x + s[0]) if cap == "z" else (c.x + s[1], c.y + s[0])
    return _object(name, bm, mat, root, smooth=25)


def _lathe(name, profile, mat, root, at=(0, 0, 0), out_of_wall=False, n=40, shape=None, smooth=40):
    """Turns (radius, height) pairs; `shape(turn, height)` scales the radius round the turn."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rows = []
    for r, z in profile:
        if r <= 1e-6:
            rows.append([bm.verts.new((0, 0, z))])
            continue
        row = []
        for k in range(n):
            a, rr = 2 * PI * k / n, r * (shape(k / n, z) if shape else 1)
            row.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), z)))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for k in range(n):
            q = k + 1
            corners = list(dict.fromkeys((a[k % len(a)], a[q % len(a)], b[q % len(b)], b[k % len(b)])))
            if len(corners) < 3:
                continue
            for l in bm.faces.new(corners).loops:
                near = l.vert in (a[k % len(a)], b[k % len(b)])
                l[uv].uv = (l.vert.co.z, (k + (0 if near else 1)) / n * 0.3)
    if out_of_wall:
        bmesh.ops.transform(bm, matrix=Matrix.Rotation(-PI / 2, 4, "X"), verts=bm.verts)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(at), verts=bm.verts)
    return _object(name, bm, mat, root, smooth=smooth)


def _tube(name, points, radius, mat, root):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution = "3D", radius, 4
    cu.resolution_u, cu.use_fill_caps = 10, True
    s = cu.splines.new("NURBS")
    s.points.add(len(points) - 1)
    s.use_endpoint_u, s.order_u = True, min(4, len(points))
    for p, q in zip(s.points, points):
        p.co = (*q, 1)
    o = bpy.data.objects.new(name, cu)
    _scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(o)
    me.materials.clear()
    me.materials.append(mat)
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    o = bpy.data.objects.new(name, me)
    _scene.collection.objects.link(o)
    o.parent = root
    me.shade_smooth()
    return o


def _drop_faces(o, gone):
    """Deletes the faces `gone(face)` names, once the modifiers that make them are in the mesh."""
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    o.modifiers.clear()
    o.data = me
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if gone(f)], context="FACES")
    bm.to_mesh(me)
    bm.free()


# ── the door ──
def _door(x):
    r = _root("front_door", x)
    wood, brass = _mat["wood"], _mat["brass"]
    a, top, face = 0.455, 2.19, 0.046  # half the opening, its height, how far the leaf stands out
    _board("door_gap", (-a, a), (0, 0.031), (0, top), "z", _mat["gap"], r, 0)
    lw, lh, stile, muntin = 0.449, 2.183, 0.118, 0.05
    rails = [(0.012, 0.245), (0.80, 1.01), (1.66, 1.775), (2.06, lh)]
    for s in (-1, 1):
        _board("door_stile", sorted((s * lw, s * (lw - stile))), (0.02, face), (0.012, lh), "z", wood, r)
    for z in rails:
        _board("door_rail", (-lw + stile, lw - stile), (0.02, face - 0.0006), z, "x", wood, r)
    # a panel's moulding: how far in from its edge, how far out of the wall
    bead = [(0, -0.004), (0.001, 0.004), (0.006, 0.007), (0.012, 0.005), (0.017, -0.002), (0.024, -0.006),
            (0.027, -0.013), (0.040, -0.013), (0.046, -0.012), (0.078, -0.002), (0.082, -0.001)]
    for (_, low), (high, _) in zip(rails, rails[1:]):
        _board("door_muntin", (-muntin, muntin), (0.02, face - 0.0003), (low, high), "z", wood, r)
        for s in (-1, 1):
            x0, x1 = sorted((s * muntin, s * (lw - stile)))
            _moulding("door_panel", [[(x0 + d, face + y, low + d), (x1 - d, face + y, low + d),
                                      (x1 - d, face + y, high - d), (x0 + d, face + y, high - d)]
                                     for d, y in bead], wood, r, cap="z")
    casing = [(0, 0), (0, 0.060), (0.005, 0.065), (0.028, 0.065), (0.034, 0.071), (0.040, 0.073), (0.078, 0.073),
              (0.084, 0.080), (0.092, 0.087), (0.104, 0.091), (0.116, 0.089), (0.124, 0.082), (0.132, 0.080),
              (0.132, 0)]
    _moulding("door_casing", [[(-a - d, y, 0.2), (-a - d, y, top + d), (a + d, y, top + d), (a + d, y, 0.2)]
                              for d, y in casing], wood, r, closed=False, grains="zxz")
    for s in (-1, 1):
        _board("door_plinth", sorted((s * (a - 0.003), s * (a + 0.142))), (0, 0.100), (0, 0.225), "z", wood, r, 0.005)
    hw, z = a + 0.132, top + 0.132
    _board("door_frieze", (-hw, hw), (0, 0.074), (z, z + 0.15), "x", wood, r)
    crown = [(0, 0.074), (0.006, 0.088), (0.018, 0.092), (0.022, 0.100), (0.030, 0.104), (0.048, 0.124),
             (0.060, 0.150), (0.066, 0.154), (0.090, 0.156), (0.096, 0.164), (0.108, 0.166), (0.112, 0.160)]
    _moulding("door_cornice", [[(-hw - o + 0.074, 0, z + 0.142 + h), (-hw - o + 0.074, o, z + 0.142 + h),
                                (hw + o - 0.074, o, z + 0.142 + h), (hw + o - 0.074, 0, z + 0.142 + h)]
                               for h, o in crown], wood, r, cap="x", closed=False, grains="yxy")
    _board("door_sill", (-a, a), (0, 0.105), (0, 0.012), "x", _mat["stand"], r, 0.004)
    kx, ky, kz = lw - 0.058, face - 0.001, 0.905
    _lathe("door_knob", [(0, 0), (0.029, 0), (0.030, 0.003), (0.024, 0.006), (0.013, 0.008), (0.010, 0.012),
                         (0.010, 0.030), (0.016, 0.034), (0.026, 0.044), (0.029, 0.054), (0.026, 0.064),
                         (0.016, 0.071), (0, 0.073)], brass, r, (kx, ky, kz), out_of_wall=True)
    _lathe("door_keyhole", [(0, 0), (0.014, 0), (0.015, 0.002), (0.010, 0.004), (0.004, 0.004), (0.004, 0.002),
                            (0, 0.002)], brass, r, (kx, ky, kz - 0.075), out_of_wall=True)
    for hz in (0.27, 1.10, 1.93):
        _lathe("door_hinge", [(0, -0.056), (0.005, -0.054), (0.004, -0.050), (0.0075, -0.048), (0.0075, 0.048),
                              (0.004, 0.050), (0.005, 0.054), (0, 0.056)], brass, r, (-lw - 0.002, face + 0.004, hz), n=16)
    for o in r.children:  # what lies against the wall is never seen, and would take room in the sheet
        _drop_faces(o, lambda f: f.normal.y < -0.9 and f.calc_center_median().y < 0.021)


# ── the coat stand and the umbrellas ──
def _round(profile, angle):
    return [(r * math.cos(angle), r * math.sin(angle), z) for r, z in profile]


def _coats(x, y):
    r = _root("front_coats", x, y)
    stand, brass = _mat["stand"], _mat["brass"]
    _lathe("coat_post", [
        (0, 0.17), (0.012, 0.175), (0.020, 0.19), (0.028, 0.205), (0.020, 0.225), (0.024, 0.25), (0.030, 0.30),
        (0.030, 0.46), (0.036, 0.475), (0.036, 0.49), (0.024, 0.50), (0.021, 0.56), (0.024, 0.85), (0.028, 1.05),
        (0.034, 1.065), (0.034, 1.08), (0.024, 1.09), (0.021, 1.15), (0.023, 1.36), (0.032, 1.38), (0.034, 1.44),
        (0.028, 1.47), (0.026, 1.60), (0.032, 1.62), (0.022, 1.65), (0.014, 1.70), (0.022, 1.725), (0.030, 1.755),
        (0.024, 1.785), (0.008, 1.80), (0.012, 1.812), (0, 1.825)], stand, r)
    foot = [(0.02, 0.44), (0.10, 0.43), (0.13, 0.30), (0.10, 0.16), (0.20, 0.02), (0.29, 0.013)]
    for k in range(4):
        _tube("coat_foot", _round(foot, k * PI / 2 + 0.4), 0.0135, stand, r)
    hook = [(0.02, 1.45), (0.10, 1.43), (0.18, 1.50), (0.17, 1.62), (0.21, 1.72), (0.27, 1.71)]
    for k in range(6):
        angle = k * PI / 3 + 0.2
        _tube("coat_hook", _round(hook, angle), 0.0095, stand, r)
        _lathe("coat_tip", [(0, -0.014), (0.010, -0.010), (0.014, 0), (0.010, 0.010), (0, 0.014)], brass, r,
               _round([(0.272, 1.71)], angle)[0], n=16)

    # the hat hangs on the second hook, tipped outward
    angle = PI / 3 + 0.2
    hat = bpy.data.objects.new("front_hat", None)
    _scene.collection.objects.link(hat)
    hat.parent = r
    hat.location = (0.215 * math.cos(angle), 0.215 * math.sin(angle), 1.685)
    hat.rotation_euler = (-0.35 * math.sin(angle) - 0.1, 0.38 * math.cos(angle), 0)
    oval = lambda turn, z: 1 + 0.08 * math.cos(4 * PI * turn)  # noqa: E731
    _lathe("hat_felt", [
        (0.098, -0.002), (0.115, -0.006), (0.140, 0.004), (0.146, 0.012), (0.144, 0.015), (0.138, 0.009),
        (0.115, 0), (0.100, 0.004), (0.099, 0.05), (0.093, 0.085), (0.075, 0.108), (0.045, 0.120), (0, 0.123)],
        _mat["felt"], hat, n=48, shape=oval)
    _lathe("hat_ribbon", [(0.1005, 0.004), (0.1015, 0.006), (0.1008, 0.034), (0.099, 0.036)], _mat["band"], hat,
           n=48, shape=oval)
    _scarf(r, 2 * PI / 3 + 0.2)


def _scarf(root, angle):
    """Over the third hook, one fall on each side."""
    over = Vector((0.185 * math.cos(angle), 0.185 * math.sin(angle), 1.665))
    side = Vector((-math.sin(angle), math.cos(angle), 0))
    out = Vector((math.cos(angle), math.sin(angle), 0))
    across, along, length, top = 28, 70, 1.30, 0.62
    bm = bmesh.new()
    grid = []
    for j in range(along + 1):
        t = j / along
        d = t * length - top  # how far past the hook, one side negative
        far = abs(d)
        fall = math.tanh(d * 30) * (0.020 + 0.012 * min(1, far * 2))
        drop = -max(0, far - 0.02) + (0.012 - d * d * 18 if far < 0.03 else 0)
        gather = 0.055 + 0.055 * min(1, far / 0.35)
        back = d > 0
        row = []
        for i in range(across + 1):
            u = i / across - 0.5
            wave = math.sin(u * 11 + 4.8 * t + (1 if back else 0)) + 0.55 * math.sin(u * 23 - 2 * t + (2 if back else 0.4))
            fold = 0.013 * wave * (1 - 0.3 * min(1, far))
            row.append(bm.verts.new(over + side * (fall + fold * (0.6 if back else -0.6))
                                    + out * (u * gather * 1.4 + fold * 0.4) + Vector((0, 0, drop))))
        grid.append(row)
    for a, b in zip(grid, grid[1:]):
        for i in range(across):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    o = _object("scarf", bm, _mat["scarf"], root, smooth=180)
    o.modifiers.new("thick", "SOLIDIFY").thickness = 0.005


def _umbrella(root, at, lean, length=0.86, silk=None):
    """`silk` is its cover's material; without one it is a walking stick."""
    u = bpy.data.objects.new("front_umbrella", None)
    _scene.collection.objects.link(u)
    u.parent, u.location, u.rotation_euler = root, at, lean
    if silk:
        _lathe("umbrella_furl", [(0.004, 0.06), (0.010, 0.10), (0.017, 0.25), (0.023, 0.45), (0.027, 0.58),
                                 (0.022, 0.63), (0.012, 0.66), (0.008, 0.67)], silk, u, n=64, smooth=80,
               shape=lambda turn, z: 1 + 0.16 * math.sin(16 * PI * turn + z * 9))
        _lathe("umbrella_tie", [(0.0225, 0.47), (0.029, 0.472), (0.029, 0.488), (0.0225, 0.49)], silk, u)
    _lathe("umbrella_ferrule", [(0, 0), (0.005, 0.001), (0.006, 0.05), (0.005, 0.07)], _mat["brass"], u, n=16)
    _tube("umbrella_shaft", [
        (0, 0, 0.05), (0, 0, 0.3), (0, 0, length - 0.12), (0, 0, length - 0.02), (0, 0, length + 0.05),
        (0.03, 0, length + 0.085), (0.075, 0, length + 0.06), (0.080, 0, length + 0.01), (0.078, 0, length - 0.005)],
        0.0085 if silk else 0.0095, _mat["stand"], u)
    _lathe("umbrella_collar", [(0.0088, length - 0.06), (0.012, length - 0.058), (0.012, length - 0.038),
                               (0.0088, length - 0.036)], _mat["brass"], u, n=20)


def _umbrellas(x, y):
    r = _root("front_umbrellas", x, y)
    _lathe("umbrella_pot", [
        (0, 0.012), (0.100, 0.012), (0.112, 0), (0.120, 0.004), (0.120, 0.022), (0.108, 0.030), (0.106, 0.05),
        (0.110, 0.10), (0.112, 0.30), (0.110, 0.48), (0.106, 0.53), (0.112, 0.540), (0.124, 0.548), (0.127, 0.558),
        (0.122, 0.566), (0.110, 0.560), (0.103, 0.545), (0.103, 0.03), (0, 0.03)], _mat["glaze"], r, n=56)
    for z in (0.075, 0.505):
        _lathe("umbrella_ring", [(0.108, z - 0.007), (0.1155, z - 0.005), (0.1165, z), (0.1155, z + 0.005),
                                 (0.108, z + 0.007)], _mat["brass"], r, n=56)
    _umbrella(r, (0.045, -0.030, 0.035), (-0.10, -0.20, 2.5), silk=_mat["silk"])
    _umbrella(r, (-0.05, 0.03, 0.035), (0.11, 0.17, 0.4), 0.90, _mat["scarf"])
    _umbrella(r, (0, 0.06, 0.035), (0.20, -0.05, 1.3), 0.93)


# ── the rug before the door ──
def _rug_image():
    """A medallion rug drawn knot by knot, 236 by 143, each knot six texels."""
    nx, ny, texels = 236, 143, 6
    y, x = np.mgrid[0:ny, 0:nx]
    red, blue, wool, gold, green = (np.array(c) for c in (
        (0.17, 0.022, 0.018), (0.016, 0.028, 0.052), (0.30, 0.23, 0.14), (0.22, 0.115, 0.035), (0.030, 0.060, 0.040)))
    im = np.empty((ny, nx, 3))
    im[:] = red
    cx, cy = nx // 2, ny // 2
    dx, dy = abs(x - cx), abs(y - cy)
    side, end = np.minimum(x, nx - 1 - x), np.minimum(y, ny - 1 - y)
    edge, run = np.minimum(side, end), np.where(side < end, dy, dx)
    im[(dx % 14 - 7) ** 2 + (dy % 14 - 7) ** 2 < 4] = gold
    corner = (dx - (cx - 30)) + (dy - (cy - 30)) * 1.35 > -26
    im[corner] = blue
    im[corner & ((dx % 10 - 5) ** 2 + (dy % 10 - 5) ** 2 < 3)] = wool
    medallion = dx * 0.52 + dy + 2.0 * np.round(np.cos(np.arctan2(dy, dx + 0.01) * 8))
    for reach, c in ((42, gold), (40, blue), (31, wool), (29, green), (19, gold), (17, red), (8, wool), (5, blue)):
        im[medallion < reach] = c
    im[edge < 29] = gold
    im[edge < 28] = wool
    im[edge < 25] = blue
    border, diamond = (edge < 25) & (edge > 8), abs(run % 18 - 9) + abs(edge - 16)
    im[border & (diamond < 7)] = red
    im[border & (diamond < 3)] = gold
    im[(edge > 9) & (edge < 24) & (run % 18 < 1)] = green
    im[edge < 8] = wool
    im[(edge < 7) & (run % 6 < 3)] = red
    im[edge < 3] = blue
    g = np.random.default_rng(3)
    im = im * (1 + g.normal(0, 0.08, (ny, 1, 1)) + g.normal(0, 0.07, (ny, nx, 1)))
    big = np.ones((ny * texels, nx * texels, 4), np.float32)
    big[..., :3] = np.clip(im.repeat(texels, 0).repeat(texels, 1), 0, 1)
    big[..., :3] *= 1 + g.normal(0, 0.10, (ny * texels, nx * texels, 1))
    img = bpy.data.images.new("front_mat", nx * texels, ny * texels, float_buffer=True)
    img.colorspace_settings.name = "Linear Rec.709"
    img.pixels.foreach_set(np.clip(big, 0, 1).ravel())
    img.pack()
    return img


def _rug(x, y, yaw, w=1.42, h=0.86):
    r = _root("front_mat", x, y, yaw)
    m = _pbr("front_mat", (1, 1, 1), 1, sheen=0.3)
    t = m.node_tree.nodes.new("ShaderNodeTexImage")
    t.image = _rug_image()
    m.node_tree.links.new(t.outputs[0], m.node_tree.nodes["Principled BSDF"].inputs["Base Color"])

    def at(u, v):
        return Vector(((u - 0.5) * w + 0.004 * math.sin(9 * v), (v - 0.5) * h + 0.005 * math.sin(7 * u + 1),
                       0.008 + 0.0025 * math.sin(11 * u + 5 * v) * math.sin(6 * v)))

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    nu, nv = 60, 36
    grid = [[bm.verts.new(at(i / nu, j / nv)) for i in range(nu + 1)] for j in range(nv + 1)]
    for j in range(nv):
        for i in range(nu):
            corners = ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))
            for l, (a, b) in zip(bm.faces.new([grid[b][a] for a, b in corners]).loops, corners):
                l[uv].uv = (a / nu, b / nv)
    cloth = _object("mat_cloth", bm, m, r, smooth=180)
    thick = cloth.modifiers.new("thick", "SOLIDIFY")
    thick.thickness, thick.offset = 0.007, -1
    _drop_faces(cloth, lambda f: f.normal.z < -0.5)  # its underside would take half the sheet

    bm = bmesh.new()
    rng = random.Random(2)
    for end in (0, 1):
        out = 1 if end else -1
        for k in range(86):
            p = at(end, (k + 0.5) / 86)
            length, skew, hw = rng.uniform(0.035, 0.055), rng.gauss(0, 0.010), 0.0030
            bm.faces.new([bm.verts.new(c) for c in (
                (p.x, p.y - hw, 0.009), (p.x, p.y + hw, 0.009),
                (p.x + out * length, p.y + skew + hw, 0.003), (p.x + out * length, p.y + skew - hw, 0.003))])
    fringe = _object("mat_fringe", bm, _pbr("mat_fringe", (0.34, 0.27, 0.17), 1), r)
    bm = bmesh.new()
    bm.from_mesh(fringe.data)
    for f in bm.faces:  # one-sided strands, each looking up
        if f.normal.z < 0:
            f.normal_flip()
    bm.to_mesh(fringe.data)
    bm.free()


# ── the clock ──
def _turn_hand(o, turn_to):
    """Turns one hand about its pin, so its tip points `turn_to` of the way round the dial."""
    pin = o.matrix_world.translation.copy()
    tip = max((o.matrix_world @ v.co - pin for v in o.data.vertices), key=lambda d: d.length)
    turn = turn_to * 2 * PI - math.atan2(tip.x, tip.z)  # the dial looks along -y: x is its right
    spin = Matrix.Translation(pin) @ Matrix.Rotation(turn, 4, "Y") @ Matrix.Translation(-pin)
    o.matrix_world = spin @ o.matrix_world


def _clock(x, y):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(INPUTS, "polyhaven", CLOCK, CLOCK + "_2k.gltf"))
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    parts = [o for o in new if o.type == "MESH"]
    _turn_hand(next(o for o in parts if o.name.endswith("HourHand")), (HOUR % 12 + MINUTE / 60) / 12)
    _turn_hand(next(o for o in parts if o.name.endswith("MinuteHand")), MINUTE / 60)
    bpy.context.view_layer.update()
    points = [o.matrix_world @ v.co for o in parts for v in o.data.vertices]
    lo = [min(p[i] for p in points) for i in range(3)]
    hi = [max(p[i] for p in points) for i in range(3)]
    r = _root("front_clock", x, y)
    # its back to the wall, its dial to the room
    stand = Matrix.Rotation(PI, 4, "Z") @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -hi[1], -lo[2]))
    for o in parts:
        mw = o.matrix_world.copy()
        o.parent = r
        o.matrix_parent_inverse = Matrix()
        o.matrix_basis = stand @ mw
        # the page draws every baked mesh opaque, so its pane would hide the dial
        pane = [i for i, s in enumerate(o.material_slots) if "glass" in s.name.lower()]
        turned = o.matrix_basis.to_3x3()
        _drop_faces(o, lambda f: f.material_index in pane or (
            (turned @ f.normal).normalized().y < -0.98 and (o.matrix_basis @ f.calc_center_median()).y < 0.02))
    for o in new:
        if o.type != "MESH":
            bpy.data.objects.remove(o)
    for m in {s.material for o in parts for s in o.material_slots}:
        nt = m.node_tree
        p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        # less gilt than the scan: its dial blew out orange by the reading lamp
        for name, how, value in (("Roughness", "MAXIMUM", 0.4), ("Metallic", "MULTIPLY", 0.12)):
            if p.inputs[name].links:
                x = nt.nodes.new("ShaderNodeMath")
                x.operation = how
                x.inputs[1].default_value = value
                nt.links.new(p.inputs[name].links[0].from_socket, x.inputs[0])
                nt.links.new(x.outputs[0], p.inputs[name])
        if p.inputs["Base Color"].links:
            colour = p.inputs["Base Color"].links[0].from_socket
            nt.links.new(_times(nt, colour, (0.62, 0.58, 0.56)), p.inputs["Base Color"])


def dress_front_wall(scene, wall_y):
    global _scene, _wall_y
    _scene, _wall_y = scene, wall_y
    _random.seed(5)
    _materials()
    _door(1.0)
    _rug(1.0, 0.72, 0.03)
    _clock(4.3, 0.045)
    _coats(-2.35, 0.40)
    _umbrellas(-3.65, 0.22)
    bpy.context.view_layer.update()
