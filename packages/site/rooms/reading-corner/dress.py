"""#593: the reading corner's furniture, pictures, side walls and lights, set into build_room.py's
room so they are baked with it. Run by `build_room.py --dress`; dress(scene, repo) returns the
meshes to join and bake, one atlas each.

The positions are the owner's block-out, kept as data in layout.json beside this file (ADR-0161):
the one-off dump of the untracked layout-study.blend, so no .blend is an input. The helpers it runs
(desk_dress, side_walls, chandelier, frames, throw, chair_texture, chair_seat, ceiling,
abandoned_shelf, front_door) are in rooms/shared/dress/.
"""
import json
import math
import os

import bpy
from mathutils import Vector

from room_paths import INPUTS  # noqa: E402  (build_room.py puts rooms/shared on sys.path)

M = 3.11
HERE = os.path.dirname(os.path.abspath(__file__))
SHARED_DRESS = os.path.normpath(os.path.join(HERE, "..", "shared", "dress"))
FACE_CAP = 25000          # a quick bake: anything denser is decimated to this
SMALL_CAP = {"desk_sand_blotter": 4000}
WALL_Y = -13.0          # the front wall (#620): the door and what stands by it are set out from here
DESK_SHIFT = -0.95        # the desk group's move toward the front (#620); passed to desk_dress.dress_desk as `shift`


def _helper(name):
    path = os.path.join(SHARED_DRESS, name + ".py")
    g = {"__name__": name, "__file__": path}
    exec(open(path, encoding="utf-8").read(), g)
    return g


def _import(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    bpy.context.view_layer.update()
    return [o for o in bpy.data.objects if o not in before]


def _bbox(objs):
    pts = [o.matrix_world @ Vector(c) for o in objs if o.type == "MESH" for c in o.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    return lo, hi


def _drop(name):
    o = bpy.data.objects.get(name)
    if o:
        for c in list(o.children_recursive):
            bpy.data.objects.remove(c, do_unlink=True)
        bpy.data.objects.remove(o, do_unlink=True)


def _place(scene, box_name, path, fit="height", yaw=0.0, real=False, back_x=None):
    """audition_study.place: the model on the block-out box's foot, the box then removed."""
    box = bpy.data.objects[box_name]
    objs = _import(path)
    lo, hi = _bbox(objs)
    pivot = bpy.data.objects.new("P_" + box_name, None)
    scene.collection.objects.link(pivot)
    pivot.location = ((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z)
    if back_x is not None:
        pivot.location.x = lo.x
    bpy.context.view_layer.update()
    for o in objs:
        if o.parent is None:
            mw = o.matrix_world.copy()
            o.parent = pivot
            o.matrix_world = mw
    k = M if real else box.dimensions.z / (hi - lo).z
    pivot.scale = (k, k, k)
    pivot.rotation_euler.z = math.radians(yaw)
    pivot.location = (box.location.x, box.location.y, box.location.z)
    if back_x is not None:
        pivot.location.x = back_x
    _drop(box_name)
    return objs


def _root(o):
    while o.parent:
        o = o.parent
    return o


# the pictures' flat paper (canvas, mount, wash lines) gets an atlas of its own: sharing one with the
# carved mouldings, the thousands of tiny ornament islands left the paintings a few pixels each
PICTURE_PARTS = ("_picture", "_mount", "_washline")
# a group's bake (build_room.py): "high" bakes it from the full scan, as the armchair is; "split"
# bakes its colour sharp in an atlas of its own and its light soft beside it, as the floor is; with
# neither it is one lit atlas, glossy seen from the site camera (metal keeps its sheen only there)
def _split(albedo, light, scale=2.0):
    return {"split": {"albedo": albedo, "light": light, "scale": scale}}


# the page hides a piece with `wall_z` while the camera is past that z, outside the wall the piece stands
# on (room-cutaway.ts). The rug lies on the floor, so it stays with it
FRONT = {"extras": {"wall_z": -WALL_Y}}

OPTS = {
    "room_pictures": _split(4096, 512, 4.0),     # the lit paintings reach 4
    "room_map": _split(2048, 512, 4.0),
    "room_desk_chair": {"high": True, "faces": 60000, "res": 4096},  # as the armchair: its own 4096
    "room_desk": _split(4096, 2048, 4.0),          # under the banker's lamp: light past 2 survives; its own 4096
    "room_plant": _split(2048, 1024, 4.0),
    "room_desk_props": _split(4096, 1024, 4.0),
    # brass, glass and the watch read by their glints: one lit atlas, seen from the site camera
    "room_desk_glints": {"res": 2048},
    "room_chest": _split(4096, 1024),
    "room_shelf": _split(2048, 512),
    "room_globe": _split(2048, 512),
    "room_floor_books": _split(2048, 512, 4.0),
    "room_doorway": {"res": 2048, **FRONT},
    "room_hall": {"res": 4096, **FRONT},          # the tall clock's dial and case, the coat stand, the umbrellas
    "room_doormat": {"res": 2048},
}

GROUPS = (  # mesh name -> roots (by name or prefix) whose meshes it joins
    ("room_pictures", ()),
    # the map alone: packed among the mouldings' thousands of islands it got a sliver and baked black
    ("room_map", ("map_above_desk",)),
    ("room_desk_chair", ("P_L_desk_chair",)),
    ("room_walls", ("left_wall_dress", "right_wall_dress", "L_left_wall", "L_right_wall")),
    ("room_frames", ("F_",)),
    ("room_desk", ("P_L_desk",)),
    ("room_plant", ("P_L_plant",)),  # its own atlas: sharing the desk's, its leaves came out soft
    ("room_desk_glints", ("P_L_oil_lamp", "desk_spectacles", "desk_pocket_watch", "desk_inkwell", "desk_pen")),
    ("room_desk_props", ("desk_",)),
    ("room_chest", ("P_L_basket", "throw")),
    ("room_shelf", ("P_L_clock", "P_encyclopedia")),
    ("room_globe", ("P_L_globe",)),
    ("room_floor_books", ("floor_books_",)),
    ("room_chandelier", ("chandelier",)),
    ("room_doorway", ("front_door",)),
    ("room_hall", ("front_clock", "front_coats", "front_umbrellas")),
    ("room_doormat", ("front_mat",)),
    ("room_ceiling", ("ceiling_dress",)),  # its own atlas: the popcorn's grain is the bake's
)


# (dx, dy) on a block-out box. The plant and Aristotle close in on the bookcase, Aristotle centred
# on the wall between the bookcase's edge (x -1.79) and the left wall, and the picture group right of
# the bookcase centred between its edge (x 1.79) and the right wall, and the banker's lamp moves
# along the desk toward its right end
MOVES = {
    "L_plant": (1.325, 0.0),
    "L_melencolia_I.001": (0.7077, 0.0),
    "L_jerome": (-0.4575, 0.0),
    "L_melencolia_I": (-0.4575, 0.0),
    "L_knight": (-0.4575, 0.0),
    "L_oil_lamp": (0.0, 0.4 + DESK_SHIFT),
    # the room revision (#620): the globe clear of the right wall and the chest, the desk group
    # (desk, chair, lamp here; the props and the map above them in desk_dress.py) 0.95 toward the front
    # so it sits centred on the longer left wall
    "L_globe": (-0.707786, -1.357215),
    "L_desk": (0.0, DESK_SHIFT),
    "L_desk_chair": (0.0, DESK_SHIFT),
}


def _load_layout(scene):
    """The block-out's boxes, built from layout.json: each L_<name> keeps its mesh, transform and rotation mode."""
    with open(os.path.join(HERE, "layout.json"), encoding="utf-8") as f:
        rows = json.load(f)["objects"]
    made = {}
    for row in rows:
        me = bpy.data.meshes.new(row["name"])
        me.from_pydata([tuple(v) for v in row["verts"]], [], row["faces"])
        me.update()
        o = bpy.data.objects.new(row["name"], me)
        o.rotation_mode = row["rotation_mode"]
        o.location = row["location"]
        o.rotation_euler = row["rotation_euler"]
        o.rotation_quaternion = row["rotation_quaternion"]
        o.scale = row["scale"]
        scene.collection.objects.link(o)
        made[row["name"]] = o
    for row in rows:
        if row["parent"]:
            made[row["name"]].parent = made[row["parent"]]
    return made


def dress(scene, repo):
    PH = os.path.join(INPUTS, "polyhaven")
    SF = os.path.join(INPUTS, "sketchfab")
    before = set(bpy.data.objects)

    # the owner's block-out: its boxes give every position
    _load_layout(scene)
    # the owner's moves since the block-out, once the real bookcase's width (3.58) was known
    for n, d in MOVES.items():
        bpy.data.objects[n].location += Vector((d[0], d[1], 0))
    bpy.context.view_layer.update()
    chest_yaw = math.degrees(bpy.data.objects["L_chair"].rotation_euler.z)
    # what build_room.py builds itself, and the bookcase (its proxy is build_room's)
    # and the wishlist's box, which two low stacks of books replace (desk_dress.dress_floor_books),
    # and the abandoned books' box, where the page builds a bookcase live (abandoned_shelf.py)
    for n in ("L_rug", "L_chair", "L_side_table", "L_floor_lamp", "L_back_wall", "L_floor", "L_bookcase", "L_wishlist_stacks", "L_abandoned_shelf"):
        _drop(n)
    # ── the audition's furniture, as audition_study.py places it ──
    _place(scene, "L_plant", os.path.join(SF, "monstera", "monstera_1k.glb"))
    _place(scene, "L_desk", os.path.join(SF, "victorian_desk", "victorian_desk_2k.glb"), back_x=-7.86)
    for n in ("desk:polySurface1", "desk:polySurface12", "desk:polySurface13", "desk:polySurface18",
              "desk:polySurface19", "desk:polySurface20", "desk:polySurface25"):
        bpy.data.objects[n].location = (0, 0, 0)
        bpy.data.objects[n].rotation_quaternion = (1, 0, 0, 0)
    dm = bpy.data.materials["deskinitialShadingGroup1"]
    dp = next(n for n in dm.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    for link in list(dp.inputs["Alpha"].links):
        dm.node_tree.links.remove(link)
    dp.inputs["Alpha"].default_value = 1.0
    _place(scene, "L_desk_chair", os.path.join(SF, "chair_england_1750", "chair_4k.glb"), yaw=-90)
    chair = bpy.data.objects["P_L_desk_chair"]
    _helper("chair_seat")["rebuild_seat"](chair, *_helper("chair_texture")["texture_chair"](chair))
    _place(scene, "L_globe", os.path.join(SF, "globe_victorian", "globe_victorian_4k.glb"), yaw=200)
    _place(scene, "L_basket", os.path.join(PH, "treasure_chest", "treasure_chest_2k.gltf"), real=True, yaw=chest_yaw)
    chest = bpy.data.objects["P_L_basket"]
    chest.location += Vector((math.sin(chest.rotation_euler.z), -math.cos(chest.rotation_euler.z), 0)) * 0.35 * M
    bpy.context.view_layer.update()
    _helper("throw")["add_throw"](scene, chest, frames=45)
    _place(scene, "L_clock", os.path.join(PH, "mantel_clock_01", "mantel_clock_01_2k.gltf"), real=True, yaw=-90)
    # turned 45 degrees clockwise from square to the desk's front: a lamp set on a diagonal reads as placed by hand
    _place(scene, "L_oil_lamp", os.path.join(SF, "bankers_lamp", "bankers_lamp_1k.glb"), real=True, yaw=-45)
    bpy.data.objects["P_L_oil_lamp"].scale *= 1.15
    brass = next(n for n in bpy.data.materials["gold"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    brass.inputs["Base Color"].default_value = (0.62, 0.44, 0.2, 1)
    brass.inputs["Roughness"].default_value = 0.3
    shade = next(n for n in bpy.data.materials["glass"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shade.inputs["Emission Color"].default_value = (0.05, 0.55, 0.12, 1)
    shade.inputs["Emission Strength"].default_value = 0.15
    frames = _helper("frames")
    frames["hang_all"](scene)
    for n in frames["HANG"]:
        _drop(n)
    dd = _helper("desk_dress")
    dd["dress_desk"](scene, repo, shift=DESK_SHIFT)
    dd["dress_floor_books"](scene, repo)
    dd["_group"]("P_encyclopedia", dd["_keep"](dd["_import"](os.path.join(PH, "book_encyclopedia_set_01", "book_encyclopedia_set_01_2k.gltf"), scene), ("book_encyclopedia",)),
                 scene, (9.5, -4.5), yaw_deg=-90, z=2.8)
    # the clock and the encyclopedias stand on the abandoned books' bookcase, lower than the box was
    top, middle = _helper("abandoned_shelf")["place_abandoned_slot"](scene)
    for n in ("P_encyclopedia", "P_L_clock"):
        bpy.data.objects[n].location.x = middle
        bpy.data.objects[n].location.z = top
    clock = bpy.data.objects["P_L_clock"]
    clock.location.y -= 0.08  # its end stood past the box's
    _helper("side_walls")["dress_side_walls"](scene, os.path.join(INPUTS, "derived", "wallpaper-willow.png"))
    _helper("ceiling")["dress_ceiling"](scene)
    _helper("front_door")["dress_front_wall"](scene, WALL_Y)
    _helper("chandelier")["hang_chandelier"](scene, repo, fill_off=False)

    # ── light: the chandelier replaces the overhead fill; the banker's lamp pools on the desk ──
    _drop("room_fill")
    bl = bpy.data.lights.new("bankers_lamp", "SPOT")
    bl.energy, bl.color, bl.shadow_soft_size, bl.spot_size, bl.spot_blend = 160, (1.0, 0.72, 0.42), 0.04, 2.4, 0.6
    blo = bpy.data.objects.new("bankers_lamp", bl)
    scene.collection.objects.link(blo)
    lamp = bpy.data.objects["P_L_oil_lamp"].location
    blo.location = (lamp.x + 0.0707, lamp.y - 0.0707, 3.26)  # 0.1 in front of the lamp's post, under its shade as it turns

    # the page draws every baked mesh opaque, so baked glass hides what is behind it: the frames'
    # panes and the clock's face glass go
    for o in [o for o in bpy.data.objects if (o.name.endswith("_glass") and _root(o).name.startswith("F_"))
              or o.name.startswith("mantel_clock_01_glass")]:
        bpy.data.objects.remove(o, do_unlink=True)
    # the map ships opaque anyway; its torn-edge alpha only made the bake see through it
    for m in {s.material for o in bpy.data.objects["map_above_desk"].children_recursive for s in o.material_slots if s.material}:
        pb = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if m.use_nodes else None
        if pb:
            for link in list(pb.inputs["Alpha"].links):
                m.node_tree.links.remove(link)
            pb.inputs["Alpha"].default_value = 1.0

    # ── what bakes: every new visible mesh, single-user, decimated for a quick bake, grouped ──
    bpy.context.view_layer.update()
    new = [o for o in bpy.data.objects if o not in before and o.type == "MESH" and o.name in scene.objects
           and not o.hide_render]
    groups = {name: [] for name, _ in GROUPS}
    loose = []
    for o in new:
        r = _root(o).name
        if r.startswith("F_") and any(k in o.name for k in PICTURE_PARTS):
            groups["room_pictures"].append(o)
        else:
          for name, keys in GROUPS:
            if any(r == k or (k.endswith("_") and r.startswith(k)) or r.startswith(k + ".") for k in keys):
                groups[name].append(o)
                break
          else:
            loose.append(o.name)
        o.hide_viewport = False
        o.hide_set(False)
        if o.data.users > 1:
            o.data = o.data.copy()
        faces = len(o.data.polygons)
        cap = SMALL_CAP.get(r, FACE_CAP)
        if faces > cap and r != "P_L_desk_chair":  # the chair's high copy stays whole
            d = o.modifiers.new("quick", "DECIMATE")
            d.ratio = cap / faces
    if loose:
        print("[dress] not baked (no group):", sorted(loose))
    for name, objs in groups.items():
        print(f"[dress] {name}: {len(objs)} objects")
    return [(name, objs, OPTS.get(name, {})) for name, objs in groups.items()]
