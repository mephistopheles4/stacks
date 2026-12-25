"""Bake the scriptorium, one Blender process after another (STACKS-39).

  python packages/site/rooms/scriptorium/bake_room.py --samples 16 [--groups props,rug] [--out <folder>] [--blender <path>]

16 samples is a quick look, and `bake_group.py` says what the committed bake uses. The inputs come first: `python packages/site/rooms/shared/fetch_inputs.py scriptorium`.

First `save_room.py` builds the room once, then `bake_group.py` bakes each texture group in a process
of its own, so what one bake reserves is handed back before the next starts: all of them in one
process once reserved 71 GB. This script measures what each process reserves and stops the work

* when the PC has less than SPARE left to reserve, or
* when one process passes LIMIT.

A finished step is reused while its scripts, its inputs, its samples and Blender are the same, and a
group only while it was baked from the very room file that is there. `steps.json` in the output folder
keeps each one's key, its peak in GB and its seconds. The output folder is outside git. Windows only:
the measuring here and the denoiser in `bake_group.py` both call Windows libraries.

To add a piece to the room:

1. List its files in `inputs.json`, and fetch them.
2. Build it: a scan, a book or a leaf in `dress.py`; the shell, cloth and small things in `layout.py`;
   the vault in `vault.py`; what stands by the front wall in `front.py`; a new material in `kit.KINDS`.
   A piece drawn elsewhere is in `drawn.glb`, which `shapes.py` reads.
3. Enter it in `kit.OBJ` and name it in one group of `groups.py`. `save_room.py` refuses when the two
   differ, but a piece in neither is only a shadow, and nothing warns.
4. Look at it with `render.py`. Save the room with `save_room.py`, and run `check_room.py` on the file it
   wrote. Then bake its group.
5. Put it in the served room with `pack_room.py`, whose first lines name the two steps after it.
"""
import argparse
import ctypes
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
from ctypes import wintypes

HERE = os.path.dirname(os.path.abspath(__file__))
SHARED = os.path.normpath(os.path.join(HERE, "..", "shared"))
REPO = os.path.normpath(os.path.join(HERE, "..", "..", "..", ".."))
sys.path[:0] = [HERE, SHARED]

import fetch_inputs  # noqa: E402
from groups import GROUPS  # noqa: E402
from room_paths import inputs_dir  # noqa: E402

GB = 1 << 30
SPARE = 8 * GB
LIMIT = 40 * GB
LEAST = 1 * GB  # every step holds more; less means the process measured was only a launcher
NOT_THE_ROOM = ("bake_room.py", "bake_group.py", "check_room.py", "render.py", "pack_room.py")
ROOM_FILES = [os.path.join(HERE, n) for n in sorted(os.listdir(HERE)) if n.endswith(".py") and n not in NOT_THE_ROOM] \
    + [os.path.join(HERE, n) for n in ("drawn.glb", "inputs.json")] \
    + [os.path.join(SHARED, n) for n in ("rug.py", "lightmaps.py", "room_paths.py")]
GROUP_FILES = [os.path.join(HERE, "bake_group.py")]


class Stopped(Exception):
    """The work must not go on; the message says why."""


# ── memory ─────────────────────────────────────────────────────────────────
class _Process(ctypes.Structure):  # PROCESS_MEMORY_COUNTERS
    _fields_ = [("cb", wintypes.DWORD), ("faults", wintypes.DWORD)] + [(n, ctypes.c_size_t) for n in (
        "peak_working_set", "working_set", "peak_paged_pool", "paged_pool", "peak_nonpaged_pool", "nonpaged_pool", "reserved", "peak_reserved")]


class _System(ctypes.Structure):  # MEMORYSTATUSEX
    _fields_ = [("cb", wintypes.DWORD), ("load", wintypes.DWORD)] + [(n, ctypes.c_uint64) for n in (
        "physical", "physical_left", "reservable", "reservable_left", "address_space", "address_space_left", "extended_left")]


def peak_reserved(handle):
    """The most memory a process has had reserved so far, in bytes. Works once it has ended too."""
    m = _Process(cb=ctypes.sizeof(_Process))
    if not ctypes.windll.psapi.GetProcessMemoryInfo(wintypes.HANDLE(int(handle)), ctypes.byref(m), m.cb):
        raise ctypes.WinError()
    return m.peak_reserved


def left_to_reserve():
    m = _System(cb=ctypes.sizeof(_System))
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)):
        raise ctypes.WinError()
    return m.reservable_left


def watched(command, log):
    """Run a command to its end, or stop it at a memory limit. Returns its peak in bytes."""
    if left_to_reserve() < SPARE:
        raise Stopped(f"not started: the PC has {left_to_reserve() / GB:.1f} GB left to reserve, and {SPARE / GB:.0f} must stay free. Close something and run this again.")
    with open(log, "w", encoding="utf8") as f:
        child = subprocess.Popen(command, stdout=f, stderr=subprocess.STDOUT, cwd=REPO)
        try:
            while child.poll() is None:
                peak, left = peak_reserved(child._handle), left_to_reserve()
                if peak > LIMIT:
                    raise Stopped(f"stopped: this step reserved {peak / GB:.1f} GB, over the limit of {LIMIT / GB:.0f}.")
                if left < SPARE:
                    raise Stopped(f"stopped: the PC has {left / GB:.1f} GB left to reserve, and {SPARE / GB:.0f} must stay free. This step's own peak was {peak / GB:.1f} GB.")
                time.sleep(0.5)
        finally:
            if child.poll() is None:
                child.kill()
                child.wait()
    peak = peak_reserved(child._handle)
    if child.returncode:
        raise Stopped(f"Blender failed with code {child.returncode}; its output is in {log}")
    if peak > LIMIT:  # reached after the last look
        raise Stopped(f"not kept: this step reserved {peak / GB:.1f} GB, over the limit of {LIMIT / GB:.0f}.")
    if peak < LEAST:
        raise Stopped(f"not kept: this step reserved only {peak / GB:.2f} GB, so {command[0]} is not Blender itself and the limits did not watch it.")
    return peak


# ── steps ──────────────────────────────────────────────────────────────────
def key_of(files, *more):
    h = hashlib.sha256()
    for path in files:
        h.update(fetch_inputs.sha256_of(path).encode())
    h.update(json.dumps(more).encode())
    return h.hexdigest()


class Steps:
    """What is finished in the output folder."""

    def __init__(self, out):
        self.out = out
        self.path = os.path.join(out, "steps.json")
        self.done = {}
        if os.path.isfile(self.path):
            with open(self.path, encoding="utf8") as f:
                self.done = json.load(f)

    def _save(self):
        with open(self.path + ".new", "w", encoding="utf8", newline="\n") as f:
            json.dump(self.done, f, indent=2)
        os.replace(self.path + ".new", self.path)

    def run(self, name, key, makes, command):
        if self.done.get(name, {}).get("key") == key and all(os.path.isfile(os.path.join(self.out, m)) for m in makes):
            print(f"[bake] {name}: unchanged, kept", flush=True)
            return
        self.done.pop(name, None)  # a step that stops half way leaves no claim to be finished
        self._save()
        for m in makes:  # so that a file found afterwards is this run's
            if os.path.isfile(os.path.join(self.out, m)):
                os.remove(os.path.join(self.out, m))
        start = time.time()
        try:
            peak = watched(command, os.path.join(self.out, name + ".log"))
        except Stopped as e:
            raise Stopped(f"{name}: {e}") from None
        missing = [m for m in makes if not os.path.isfile(os.path.join(self.out, m))]
        if missing:
            raise Stopped(f"{name}: Blender ended without writing {missing}")
        self.done[name] = {"key": key, "peak_gb": round(peak / GB, 1), "seconds": round(time.time() - start)}
        self._save()
        print(f"[bake] {name}: {self.done[name]['seconds']} s, {self.done[name]['peak_gb']} GB at most", flush=True)


def the_program(given):
    """Blender's own program and version. What was given may be a launcher that starts Blender as its
    child, and the memory limits would then watch and stop the launcher only."""
    ask = "import bpy; print('[blender]', bpy.app.binary_path, bpy.app.version_string, sep='|')"
    said = subprocess.run([given, "-b", "--factory-startup", "--python-expr", ask], capture_output=True, text=True, encoding="utf8", errors="replace").stdout
    for line in said.splitlines():
        if line.startswith("[blender]|"):
            return line.split("|")[1:]
    sys.exit(f"[bake] {given} did not answer as Blender does; pass blender.exe itself")


def unlisted():
    """Files in the inputs folder that inputs.json does not name. A script could read one, and the
    room would then not bake from a clean copy."""
    with open(os.path.join(HERE, "inputs.json"), encoding="utf8") as f:
        listed = {os.path.normcase(os.path.normpath(e["dest"])) for e in json.load(f)["inputs"]}
    top = inputs_dir("scriptorium")
    found = [os.path.relpath(os.path.join(d, n), top) for d, _, names in os.walk(top) for n in names]
    return sorted(f for f in found if os.path.normcase(f) not in listed)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--samples", type=int, required=True)
    p.add_argument("--groups", default=",".join(GROUPS))
    p.add_argument("--out", default=os.path.join(REPO, "artifacts", "bakes", "scriptorium"))
    p.add_argument("--blender", default=os.environ.get("BLENDER") or shutil.which("blender"))
    args = p.parse_args()
    if sys.platform != "win32":
        sys.exit("[bake] this script measures memory the Windows way, and runs nowhere else")
    if not args.blender:
        sys.exit("[bake] no Blender: pass --blender, or set BLENDER")
    wanted = args.groups.split(",")
    unknown = set(wanted) - set(GROUPS)
    if unknown:
        sys.exit(f"[bake] no such group: {', '.join(sorted(unknown))}")
    if not fetch_inputs.verify_room("scriptorium"):
        sys.exit(1)
    if extra := unlisted():
        sys.exit(f"[bake] inputs.json does not name these files in the inputs folder: {', '.join(extra)}")
    out = os.path.abspath(args.out)
    os.makedirs(out, exist_ok=True)

    def blender(script, *more):
        return [program, "-b", "--factory-startup", "--python-exit-code", "1", "-P", os.path.relpath(os.path.join(HERE, script), REPO), "--", *more]

    steps = Steps(out)
    program, version = the_program(args.blender)
    room = key_of(ROOM_FILES, version)
    room_file = os.path.join(out, "room.blend")
    try:
        steps.run("room", room, ["room.blend", "slots.json"], blender("save_room.py", "--out", out))
        built = fetch_inputs.sha256_of(room_file)  # a room built again may lie in other folds
        for g in wanted:
            steps.run(g, key_of(GROUP_FILES, room, built, version, args.samples), [g + ".glb", g + ".png", f"bake/{g}.webp"],
                      blender("bake_group.py", "--room", room_file, "--group", g, "--samples", str(args.samples)))
    except Stopped as e:
        sys.exit(f"[bake] {e}")


if __name__ == "__main__":
    main()
