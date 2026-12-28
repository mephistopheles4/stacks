"""Bake one group of the scriptorium into one texture (STACKS-39).

  blender -b --factory-startup --python-exit-code 1 -P packages/site/rooms/scriptorium/bake_group.py -- \
      --room <folder>/room.blend --group props --samples 512

Beside room.blend it writes <group>.glb (the group as one mesh, laid out on the sheet),
bake/<group>.webp (colour and light together, as the page draws it) and <group>.png, the same picture
without loss, so a texture can be made smaller later without a new bake. Run by bake_room.py.
"""
import argparse
import ctypes
import math
import os
import sys

os.environ["STACKS_ROOM"] = "scriptorium"
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "shared")]

import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import card  # noqa: E402
import lightmaps  # noqa: E402
from groups import ANGLE, ANGLE_OF, GROUPS, OWN_LAYOUT, REACH, SIZE, TILE  # noqa: E402

MARGIN = 4  # pixels kept between patches, and bled past each one's edge
# places all over the room, from the floor to under the vault: a face turned away from every one of them is never seen
ZONE = [(x, y, z) for x in (-2.9, -1.6, -0.3, 1.0, 2.2) for y in (-0.4, -1.6, -2.8, -4.1, -5.4) for z in (0.15, 1.2, 2.2, 3.2)]


# ── numbers off a mesh ─────────────────────────────────────────────────────
def per_face(o, what, width=1, kind=np.float32):
    v = np.empty(len(o.data.polygons) * width, kind)
    o.data.polygons.foreach_get(what, v)
    return v.reshape(-1, width) if width > 1 else v


def to_corners(o, faces):
    """One value per face, spread over its corners."""
    return np.repeat(faces, per_face(o, "loop_total", kind=np.int32), axis=0)


def corners(layer):
    v = np.empty(len(layer.uv) * 2, np.float32)
    layer.uv.foreach_get("vector", v)
    return v.reshape(-1, 2)


def lay(layer, v):
    layer.uv.foreach_set("vector", np.ascontiguousarray(v, np.float32).ravel())


def seen(o):
    """Per face: can any place in the room see its front."""
    middle, normal = per_face(o, "center", 3), per_face(o, "normal", 3)
    back = o.matrix_world.inverted()
    see = np.zeros(len(middle), bool)
    for q in ZONE:
        d = np.array(back @ Vector(q), np.float32) - middle
        see |= (normal * d).sum(1) > -0.08 * np.linalg.norm(d, axis=1)
    return see


def reach(o):
    """How far the piece is from the start view, in metres, never less than one."""
    v = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get("co", v)
    eye = np.array(o.matrix_world.inverted() @ bpy.context.scene.camera.location)
    return REACH.get(o.name) or max(1.0, float(np.percentile(np.linalg.norm(v.reshape(-1, 3) - eye, axis=1), 10)))


# ── the sheet ──────────────────────────────────────────────────────────────
def in_edit_mode(objs, faces, step):
    """Run a UV operator on the faces picked in each piece."""
    for o in objs:
        o.data.polygons.foreach_set("select", faces[o.name])
        o.data.update()
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    step()
    bpy.ops.object.mode_set(mode="OBJECT")


def triangles(o):
    """Each triangle's corners on the sheet, and the face it is part of."""
    o.data.calc_loop_triangles()
    n = len(o.data.loop_triangles)
    at, face = np.empty(n * 3, np.int32), np.empty(n, np.int32)
    o.data.loop_triangles.foreach_get("loops", at)
    o.data.loop_triangles.foreach_get("polygon_index", face)
    return corners(o.data.uv_layers["bake"])[at.reshape(-1, 3)], face


def on_another(objs, sees):
    """Per face: does it cover a spot of the sheet, 3 pixels wide or more, that another face has. One of the
    two would show the other's light. A folded cloth can land on itself, and so can a scan's own layout.
    A pixel belongs to the faces its middle falls in, so faces that only touch share none."""
    taken, twice, hits = np.full(SIZE * SIZE, -1, np.int64), np.zeros((SIZE, SIZE), bool), []
    for k, o in enumerate(objs):
        p, face = triangles(o)
        for i in np.flatnonzero(sees[o.name][face]):
            (x0, y0), (x1, y1), (x2, y2) = p[i].astype(float) * SIZE - 0.5
            area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
            if abs(area) < 1e-9:
                continue
            x = np.arange(max(0, math.ceil(min(x0, x1, x2))), min(SIZE - 1, math.floor(max(x0, x1, x2))) + 1)
            y = np.arange(max(0, math.ceil(min(y0, y1, y2))), min(SIZE - 1, math.floor(max(y0, y1, y2))) + 1)[:, None]
            a = ((x - x0) * (y2 - y0) - (x2 - x0) * (y - y0)) / area
            b = ((x1 - x0) * (y - y0) - (x - x0) * (y1 - y0)) / area
            pixel = (y * SIZE + x)[(a > 1e-6) & (b > 1e-6) & (a + b < 1 - 1e-6)]
            mine = k << 32 | int(face[i])
            again = pixel[(taken[pixel] >= 0) & (taken[pixel] != mine)]
            if len(again):
                twice.flat[again] = True
                hits.append((o.name, face[i], again))
            taken[pixel] = mine

    def shifted(v):
        return [np.roll(v, (j, k), (0, 1)) for j in (-1, 0, 1) for k in (-1, 0, 1)]
    spot = np.any(shifted(np.all(shifted(twice), axis=0)), axis=0).ravel()
    second = {o.name: np.zeros(len(o.data.polygons), bool) for o in objs}
    for name, f, again in hits:
        second[name][f] |= spot[again].any()
    return second


def unwrap(objs, sees, angle):
    """Give every seen face its own place on the sheet, a nearer piece a bigger one."""
    tools = bpy.context.scene.tool_settings
    tools.mesh_select_mode = (False, False, True)
    tools.use_uv_select_sync = False  # in sync, selecting a layout selects every face, the kept ones and the unseen too
    fresh = {}
    for o in objs:
        own = next((l.name for l in o.data.uv_layers if l.active_render), None) if o.name in OWN_LAYOUT else None
        o.data.uv_layers.new(name="bake", do_init=False)
        if own:
            lay(o.data.uv_layers["bake"], corners(o.data.uv_layers[own]))
        o.data.uv_layers.active = o.data.uv_layers["bake"]
        fresh[o.name] = sees[o.name] & (own is None)
    if any(f.any() for f in fresh.values()):
        in_edit_mode(objs, fresh, lambda: bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=0.0))
    for o in objs:
        if o.name in TILE:  # shift each square apart on the sheet, so the packer takes it as a piece of its own
            q = np.floor(per_face(o, "center", 3) / TILE[o.name]).astype(int)
            apart = np.stack((q[:, 0] + 40 * (q[:, 2] % 2), q[:, 1] + 40 * (q[:, 2] // 2)), 1)
            lay(o.data.uv_layers["bake"], corners(o.data.uv_layers["bake"]) + 3.0 * to_corners(o, apart))
    in_edit_mode(objs, sees, bpy.ops.uv.average_islands_scale)
    for o in objs:
        lay(o.data.uv_layers["bake"], corners(o.data.uv_layers["bake"]) / reach(o))
    for turn in range(5):
        in_edit_mode(objs, sees, lambda: bpy.ops.uv.pack_islands(rotate=True, shape_method="CONCAVE", margin_method="FRACTION", margin=MARGIN / SIZE))
        second = on_another(objs, sees)
        if not any(f.any() for f in second.values()):
            break
        for o in objs:  # away from the rest, so the packer gives them a place of their own
            lay(o.data.uv_layers["bake"], corners(o.data.uv_layers["bake"]) + 3.0 * to_corners(o, second[o.name])[:, None])
    else:
        sys.exit(f"[bake] faces still share a place on the sheet: { {n: int(f.sum()) for n, f in second.items() if f.any()} }")
    for o in objs:  # an unseen face must not bake over the ones that have a place
        lay(o.data.uv_layers["bake"], corners(o.data.uv_layers["bake"]) * to_corners(o, sees[o.name])[:, None])


def used(objs, sees):
    """The part of the sheet the seen faces cover."""
    total = 0.0
    for o in objs:
        p, face = triangles(o)
        u, v = p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]
        total += float((np.abs(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]) / 2)[sees[o.name][face]].sum())
    return total


# ── the bake ───────────────────────────────────────────────────────────────
def pixels(img):
    v = np.empty(SIZE * SIZE * 4, np.float32)
    img.pixels.foreach_get(v)
    return np.ascontiguousarray(v.reshape(-1, 4)[:, :3])


def denoise(colour, albedo, normal):
    """Noise out, texture kept: Blender's own Open Image Denoise, shown the surface's colour and slope."""
    pointer, size = ctypes.c_void_p, ctypes.c_size_t
    folder = os.path.join(os.path.dirname(bpy.app.binary_path), "blender.shared")
    os.add_dll_directory(folder)
    lib = ctypes.CDLL(os.path.join(folder, "OpenImageDenoise.dll"))
    for name, result, takes in (
            ("NewDevice", pointer, [ctypes.c_int]), ("CommitDevice", None, [pointer]), ("NewFilter", pointer, [pointer, ctypes.c_char_p]),
            ("SetSharedFilterImage", None, [pointer, ctypes.c_char_p, pointer, ctypes.c_int, size, size, size, size, size]),
            ("SetFilterBool", None, [pointer, ctypes.c_char_p, ctypes.c_bool]), ("CommitFilter", None, [pointer]), ("ExecuteFilter", None, [pointer]),
            ("GetDeviceError", ctypes.c_int, [pointer, ctypes.POINTER(ctypes.c_char_p)])):
        f = getattr(lib, "oidn" + name)
        f.restype, f.argtypes = result, takes
    device = lib.oidnNewDevice(1)  # the processor
    lib.oidnCommitDevice(device)
    task = lib.oidnNewFilter(device, b"RT")
    out = np.zeros_like(colour)
    pictures = {b"color": colour, b"albedo": np.clip(albedo, 0, 1), b"normal": normal * 2 - 1, b"output": out}
    for name, v in pictures.items():
        lib.oidnSetSharedFilterImage(task, name, v.ctypes.data, 3, SIZE, SIZE, 0, 0, 0)
    for flag in (b"hdr", b"cleanAux"):
        lib.oidnSetFilterBool(task, flag, True)
    lib.oidnCommitFilter(task)
    lib.oidnExecuteFilter(task)
    message = ctypes.c_char_p()
    if lib.oidnGetDeviceError(device, ctypes.byref(message)):
        raise RuntimeError(f"denoise: {message.value}")
    return out


def bake(objs, samples):
    scene = bpy.context.scene
    img = bpy.data.images.new("sheet", SIZE, SIZE, float_buffer=True)
    for m in {m for o in objs for m in o.data.materials}:
        n = m.node_tree.nodes.new("ShaderNodeTexImage")
        n.image = img
        m.node_tree.nodes.active = n
    scene.cycles.use_denoising = scene.cycles.use_adaptive_sampling = False
    s = scene.render.bake
    s.view_from, s.margin, s.use_clear = "ACTIVE_CAMERA", MARGIN, True
    for part in ("direct", "indirect", "diffuse", "glossy", "transmission", "emit"):
        setattr(s, "use_pass_" + part, True)
    scene.cycles.samples = 16
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"})
    albedo = pixels(img)
    bpy.ops.object.bake(type="NORMAL", normal_space="OBJECT")
    normal = pixels(img)
    scene.cycles.samples = samples
    bpy.ops.object.bake(type="COMBINED")
    clean = np.ones((SIZE * SIZE, 4), np.float32)
    clean[:, :3] = denoise(pixels(img), albedo, normal)
    img.pixels.foreach_set(clean.ravel())
    img.update()
    return img


def one_mesh(objs, sees, name):
    """The group as a single mesh: only what is seen, with the sheet's layout and one empty material."""
    m = bpy.data.materials.new(name)
    for o in objs:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.flatnonzero(~sees[o.name])], context="FACES")
        bm.to_mesh(o.data)
        bm.free()
        for layer in [l.name for l in o.data.uv_layers if l.name != "bake"]:
            o.data.uv_layers.remove(o.data.uv_layers[layer])
        o.data.transform(o.matrix_world)
        o.matrix_world = Matrix.Identity(4)
        o.data.materials.clear()
        o.data.materials.append(m)
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    return o


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--room", required=True)
    p.add_argument("--group", required=True, choices=GROUPS)
    p.add_argument("--samples", type=int, required=True)
    args = p.parse_args(sys.argv[sys.argv.index("--") + 1:])
    out = os.path.dirname(os.path.abspath(args.room))
    bpy.ops.wm.open_mainfile(filepath=os.path.abspath(args.room))
    card.use(bpy.context.scene)
    objs = [bpy.data.objects[n] for n in GROUPS[args.group]]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

    sees = {o.name: seen(o) for o in objs}
    unwrap(objs, sees, ANGLE_OF.get(args.group, ANGLE))
    print(f"[bake] {args.group}: {used(objs, sees):.0%} of the sheet used", flush=True)
    img = bake(objs, args.samples)
    lightmaps.save_image(img, os.path.join(out, "bake", args.group + ".webp"))
    bpy.context.scene.render.image_settings.file_format = "PNG"
    img.save_render(os.path.join(out, args.group + ".png"))
    one_mesh(objs, sees, args.group)
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, args.group + ".glb"), export_format="GLB", use_selection=True,
                              export_normals=False, export_image_format="NONE")


if __name__ == "__main__":
    main()
