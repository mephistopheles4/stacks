"""The scriptorium globe (STACKS-63): the ball's own colour, which turns, and the light on it, which stays.

  uv run --no-project --with numpy --with pillow --with scipy python \
      packages/site/rooms/scriptorium/globe_maps.py <lift.npz> <out folder>

`globe_lift.py` reads the ball's plain colour out of the saved scene and its baked look off the `scans`
sheet, both laid out by longitude and latitude about the ball's own axis. No bake: the light is the baked
look divided by the colour, smoothed, so at rest the two multiply back to the room as it stands.
"""
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

lift, out = sys.argv[1:3]
os.makedirs(out, exist_ok=True)
z = np.load(lift)
plain, baked = z["albedo"].astype(np.float64), z["baked"].astype(np.float64)
H, W = plain.shape[:2]


def lin(v):
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def enc(v):
    v = np.clip(v, 0, 1)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055)


def smooth(x, s):
    return np.stack([gaussian_filter(x[..., c], s, mode=("nearest", "wrap")) for c in range(x.shape[2])], -1)


# The room's film look (AgX) flattens a colour's contrast; this power does the same to the plain colour,
# so what is left to divide out is close to light alone.
FILM = 0.9
STORED = 0.4  # the light runs up to about 2, and is stored smaller
a, b = lin(plain) ** FILM, lin(baked)

# The scanner could not see behind the two rings, and left them on the ball as grey bands. They would turn
# with it, so each is filled from the map on both sides of it.
lon = (np.arange(W) + 0.5) / W * 2 * np.pi
lat = np.pi / 2 - (np.arange(H) + 0.5) / H * np.pi
up = [z[k][2] for k in ("X", "Y", "ax")]


def level_at(x):
    """The latitude where the ball faces level at a longitude: the middle of the horizon ring, near enough."""
    return np.arctan2(-(up[0] * np.cos(x) + up[1] * np.sin(x)), up[2]) - 0.022


# Smoothed widely, so no drawing stays behind in the light, but narrowly beside the rings, whose shadows
# are sharp.
off_horizon = np.abs(lat[:, None] - level_at(lon)[None])
off_meridian = np.abs(np.arcsin(np.cos(lat)[:, None] * np.cos(lon)[None]))
near = np.clip((0.3 - np.minimum(off_horizon, off_meridian)) / 0.15, 0, 1)[..., None]
near = near * near * (3 - 2 * near)
fine, wide = (smooth(a * b, s) / smooth(a * a, s) for s in (4, 20))
light = fine * near + wide * (1 - near)


def fill(v, lo, hi, feather=8):
    """v: a line of pixels along the first axis, wrapped; lo..hi filled by its mirror from either side."""
    n, y = len(v), np.arange(lo - feather, hi + feather + 1)
    t = np.clip((y - lo) / (hi - lo), 0, 1)
    t = (t * t * (3 - 2 * t))[:, None]
    new = v[(2 * (lo - feather) - y) % n] * (1 - t) + v[(2 * (hi + feather) - y) % n] * t
    k = np.clip(np.minimum(y - lo + feather, hi + feather - y) / feather, 0, 1)[:, None]
    v[y % n] = v[y % n] * (1 - k) + new * k


clean = enc(a)
HORIZON, MERIDIAN = 0.085, 0.045  # radians each side of the ring's middle
for x in range(W):  # the horizon ring: the latitude where the ball faces level, a little below its middle
    mid = (np.pi / 2 - level_at(lon[x])) / np.pi * H
    line = clean[:, x].copy()
    fill(line, int(mid - HORIZON / np.pi * H), int(mid + HORIZON / np.pi * H))
    clean[:, x] = line
for at in (np.pi / 2, 3 * np.pi / 2):  # the meridian ring, pole to pole
    mid = at / 2 / np.pi * W
    half = MERIDIAN / 2 / np.pi * W
    for y in range(H):
        line = clean[y].copy()
        fill(line, int(mid - half), int(mid + half))
        clean[y] = line


def save(name, v, size, **how):
    img = Image.fromarray((np.clip(v, 0, 1) * 255 + 0.5).astype("uint8"))
    img.resize(size, Image.LANCZOS).save(os.path.join(out, name), **how)
    return os.path.getsize(os.path.join(out, name))


sizes = {
    "colour.webp": save("colour.webp", clean, (W, H), quality=72, method=6),
    "light.webp": save("light.webp", enc(light * STORED), (512, 256), quality=90, method=6),
}
err = np.abs(enc(np.clip(a * light, 0, 1)) - baked) * 255
area = np.cos(lat)[:, None, None]
M = 0.3215  # metres in one unit of the site
site = lambda v: [float(v[0]), float(v[2]), float(-v[1])]  # Blender's up is z, the page's is y
ball = {
    "centre": [c / M for c in site(z["C"])],
    "radius": float(z["R"]) / M,
    "axis": site(z["ax"]),
    "zero": site(z["X"]),
    "stored": STORED,
}
with open(os.path.join(out, "ball.json"), "w", newline="\n") as f:
    json.dump(ball, f)
print(sizes, "mean difference from the bake at rest, of 255:", round(float((err * area).sum() / area.sum() / W / 3), 2))
print(ball)
