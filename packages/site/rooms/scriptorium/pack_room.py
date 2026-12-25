"""Pack the baked groups into the one room file the site serves (STACKS-42).

  python packages/site/rooms/scriptorium/pack_room.py [--from <bake folder>] [--keep 0.55]

Reads what `bake_room.py` left in the bake folder: <group>.glb and bake/<group>.webp for every group,
and slots.json. Writes `packages/site/public/rooms/scriptorium/`: room.glb and bake/*.webp. Then
`shared/add_room_data.mjs` puts the camera and the live lights in. `shared/encode_ktx2.mjs` and
`shared/record_build.mjs` come after, by hand.

Plain Python, no Blender: a group's file holds one mesh, and all this does to it is give it a named
node, the path of its texture, and the site's units. gltfpack then drops triangles and compresses, with
the reading corner's own flags but for -vp 16: the sheets on the desk lie half a millimetre apart, and
the default 14 bits over a room this long would round them onto each other.
"""
import argparse
import array
import json
import os
import shutil
import struct
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from groups import GROUPS, NODES  # noqa: E402

SITE = os.path.abspath(os.path.join(HERE, "..", ".."))
REPO = os.path.abspath(os.path.join(SITE, "..", ".."))
SERVED = os.path.join(SITE, "public", "rooms", "scriptorium")

# The spec's limits for this room (C11): what the reading corner costs a visitor.
MOST_TRIANGLES = 431_803
MOST_MESHES = 27

U = 0.3215  # metres in one unit of the site, as in kit.py, which needs Blender

# The piles the wishlist books lie on share the `scans` texture and need a node of their own: the page
# finds them by this name (`STACK_BASE_NODE` in room-wishlist.ts).
PILES, PILES_GROUP = "room_floor_books", "scans"
PILE_REACH = 0.95  # site units from a pile's top, seen from above, that hold the whole pile


def read_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    size = struct.unpack_from("<I", data, 12)[0]
    return json.loads(data[20:20 + size]), data[28 + size:]


def column(doc, blob, index, code):
    """One accessor's numbers, flat."""
    a = doc["accessors"][index]
    view = doc["bufferViews"][a["bufferView"]]
    width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[a["type"]]
    if a["componentType"] != {"f": 5126, "I": 5125, "H": 5123}[code] or "byteStride" in view:
        sys.exit(f"[pack] accessor {index} is not laid out as Blender's exporter lays it")
    start = view.get("byteOffset", 0) + a.get("byteOffset", 0)
    out = array.array(code)
    out.frombytes(blob[start:start + a["count"] * width * out.itemsize])
    return out


def group_mesh(folder, group):
    """A group's places in the site's units, its texture places and its corners. The bake is in metres."""
    doc, blob = read_glb(os.path.join(folder, group + ".glb"))
    if len(doc["nodes"]) != 1 or len(doc["meshes"]) != 1 or len(doc["meshes"][0]["primitives"]) != 1:
        sys.exit(f"[pack] {group}.glb is not one mesh")
    if set(doc["nodes"][0]) - {"mesh", "name"}:
        sys.exit(f"[pack] {group}.glb has a transform on its node, which this would lose")
    part = doc["meshes"][0]["primitives"][0]
    wide = doc["accessors"][part["indices"]]["componentType"] == 5125
    return (array.array("f", (v / U for v in column(doc, blob, part["attributes"]["POSITION"], "f"))),
            column(doc, blob, part["attributes"]["TEXCOORD_0"], "f"),
            array.array("I", column(doc, blob, part["indices"], "I" if wide else "H")))


def split_piles(places, corners, tops):
    """The triangles of the piles under `tops`, and the rest. A triangle that is half in is a fault."""
    def under(i):
        x, y, z = places[3 * i:3 * i + 3]
        return any(y <= t[1] + 0.02 and (x - t[0]) ** 2 + (z - t[2]) ** 2 <= PILE_REACH ** 2 for t in tops)

    piles, rest = array.array("I"), array.array("I")
    for k in range(0, len(corners), 3):
        three = corners[k:k + 3]
        inside = sum(map(under, three))
        if inside not in (0, 3):
            sys.exit("[pack] a triangle runs out of a wishlist pile: PILE_REACH takes in something else, or not all of it")
        (piles if inside else rest).extend(three)
    return piles, rest


class Glb:
    def __init__(self):
        self.doc = {"asset": {"version": "2.0", "generator": "pack_room.py"}, "scene": 0, "scenes": [{"nodes": []}],
                    "nodes": [], "meshes": [], "accessors": [], "bufferViews": [],
                    "materials": [{"name": "baked", "pbrMetallicRoughness": {"metallicFactor": 0}}]}
        self.blob = bytearray()

    def accessor(self, numbers, kind, component, **more):
        width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[kind]
        self.doc["bufferViews"].append({"buffer": 0, "byteOffset": len(self.blob), "byteLength": len(numbers) * numbers.itemsize})
        self.blob += numbers.tobytes()
        self.doc["accessors"].append({"bufferView": len(self.doc["bufferViews"]) - 1, "componentType": component,
                                      "count": len(numbers) // width, "type": kind, **more})
        return len(self.doc["accessors"]) - 1

    def node(self, node):
        self.doc["nodes"].append(node)
        self.doc["scenes"][0]["nodes"].append(len(self.doc["nodes"]) - 1)

    def mesh(self, name, texture, places, sheet, corners):
        """gltfpack moves the mesh to a node of its own below this one, and the page reads the name of the
        node above a mesh (room-data.ts). A node added here as well would put the name one too high."""
        used = sorted(set(corners))
        at = {old: new for new, old in enumerate(used)}
        places = array.array("f", (places[3 * i + n] for i in used for n in range(3)))
        sheet = array.array("f", (sheet[2 * i + n] for i in used for n in range(2)))
        corners = array.array("I", (at[i] for i in corners))
        self.doc["meshes"].append({"primitives": [{"material": 0, "attributes": {
            "POSITION": self.accessor(places, "VEC3", 5126, min=[min(places[n::3]) for n in range(3)],
                                      max=[max(places[n::3]) for n in range(3)]),
            "TEXCOORD_0": self.accessor(sheet, "VEC2", 5126)},
            "indices": self.accessor(corners, "SCALAR", 5125)}]})
        self.node({"name": name, "extras": {"baked": texture}, "mesh": len(self.doc["meshes"]) - 1})

    def write(self, path):
        self.doc["buffers"] = [{"byteLength": len(self.blob)}]
        text = json.dumps(self.doc).encode()
        text += b" " * (-len(text) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(self.blob)))
            f.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
            f.write(struct.pack("<II", len(self.blob), 0x004E4942) + self.blob)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--from", dest="folder", default=os.path.join(REPO, "artifacts", "bakes", "scriptorium"))
    p.add_argument("--keep", type=float, default=0.55, help="the share of the triangles gltfpack aims to keep")
    args = p.parse_args()
    needs = ["slots.json"] + [f for g in GROUPS for f in (g + ".glb", f"bake/{g}.webp")]
    missing = [f for f in needs if not os.path.isfile(os.path.join(args.folder, f))]
    if missing:
        sys.exit("[pack] the bake is not finished: no " + ", ".join(missing))
    node = shutil.which("node")
    gltfpack = os.path.join(REPO, "node_modules", "gltfpack", "cli.js")
    if not node or not os.path.isfile(gltfpack):
        sys.exit("[pack] this needs node and the pinned gltfpack (pnpm install)")

    with open(os.path.join(args.folder, "slots.json"), encoding="utf8") as f:
        slots = json.load(f)
    tops = [s["position"] for name, s in slots.items() if name.startswith("slot_wishlist_")]
    glb = Glb()
    for group in GROUPS:
        places, sheet, corners = group_mesh(args.folder, group)
        texture = f"bake/{group}.webp"
        if group == PILES_GROUP:
            piles, corners = split_piles(places, corners, tops)
            if not piles:
                sys.exit("[pack] no wishlist pile was found under its marker")
            glb.mesh(PILES, texture, places, sheet, piles)
            print(f"[pack] {PILES}: {len(piles) // 3} triangles")
        glb.mesh(NODES.get(group, "room_" + group), texture, places, sheet, corners)
        print(f"[pack] {group}: {len(corners) // 3} triangles")
    for name, slot in slots.items():
        glb.node({"name": name, "translation": slot["position"], "rotation": slot["rotation"],
                  **({"extras": slot["extras"]} if "extras" in slot else {})})

    shutil.rmtree(os.path.join(SERVED, "bake"), ignore_errors=True)
    os.makedirs(os.path.join(SERVED, "bake"))
    raw, out = os.path.join(args.folder, "room.raw.glb"), os.path.join(SERVED, "room.glb")
    glb.write(raw)
    subprocess.run([node, gltfpack, "-i", raw, "-o", out, "-cc", "-kn", "-ke", "-km", "-kv", "-vtf",
                    "-vp", "16", "-si", str(args.keep), "-slb"], check=True)
    os.remove(raw)

    doc, _ = read_glb(out)
    parts = [part for m in doc["meshes"] for part in m["primitives"]]
    triangles = sum(doc["accessors"][part["indices"]]["count"] // 3 for part in parts)
    above = {c: n for n in doc["nodes"] for c in n.get("children", [])}
    if lost := [i for i, n in enumerate(doc["nodes"]) if "mesh" in n and "baked" not in above.get(i, {}).get("extras", {})]:
        sys.exit(f"[pack] the page would find no texture for the meshes at nodes {lost}")
    print(f"[pack] room.glb: {triangles} triangles, {len(parts)} meshes, {os.path.getsize(out) / 1e6:.1f} MB")
    if triangles > MOST_TRIANGLES or len(parts) > MOST_MESHES:
        sys.exit(f"[pack] over the room's limit of {MOST_TRIANGLES} triangles and {MOST_MESHES} meshes")
    for group in GROUPS:
        shutil.copy(os.path.join(args.folder, "bake", group + ".webp"), os.path.join(SERVED, "bake"))
    subprocess.run([node, os.path.join(HERE, "..", "shared", "add_room_data.mjs"), "scriptorium"], check=True)


main()
