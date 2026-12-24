"""Bake the scriptorium, one Blender process after another (STACKS-39).

  python packages/site/rooms/scriptorium/bake_room.py --samples 16 [--groups props,rug] [--out <folder>] [--blender <path>]

First `save_room.py` builds the room once, then `bake_group.py` bakes each texture group in a process
of its own, so what one bake reserves is handed back before the next starts: all of them in one
process once reserved 71 GB. This script measures what each process reserves and stops the work

* when the PC has less than SPARE left to reserve, or
* when one process passes LIMIT.

A finished step is reused while its scripts, its inputs and its samples are the same; `steps.json` in
the output folder keeps each one's key, its peak in GB and its seconds. The output folder is outside
git. Windows only, as the first bake was, because the measuring is.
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

GB = 1 << 30
SPARE = 8 * GB
LIMIT = 40 * GB
ROOM_FILES = [os.path.join(HERE, n) for n in ("kit.py", "card.py", "shapes.py", "dress.py", "layout.py", "room.py", "groups.py", "save_room.py",
                                              "drawn.glb", "inputs.json")] \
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
    out = os.path.abspath(args.out)
    os.makedirs(out, exist_ok=True)

    def blender(script, *more):
        return [args.blender, "-b", "--factory-startup", "--python-exit-code", "1", "-P", os.path.relpath(os.path.join(HERE, script), REPO), "--", *more]

    steps = Steps(out)
    room = key_of(ROOM_FILES)
    room_file = os.path.join(out, "room.blend")
    try:
        steps.run("room", room, ["room.blend", "slots.json"], blender("save_room.py", "--out", out))
        for g in wanted:
            steps.run(g, key_of(GROUP_FILES, room, args.samples), [g + ".glb", g + ".png", f"bake/{g}.webp"],
                      blender("bake_group.py", "--room", room_file, "--group", g, "--samples", str(args.samples)))
    except Stopped as e:
        sys.exit(f"[bake] {e}")


if __name__ == "__main__":
    main()
