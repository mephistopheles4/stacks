"""The scriptorium globe (STACKS-63): how much of the light on it each of the room's switches gives.

  uv run --no-project --with numpy --with pillow --with scipy python \
      packages/site/rooms/scriptorium/globe_shares.py <lift.npz> <room-lights folder> <out folder>

The room's switches each have a small picture of their share of the light on the `scans` sheet
(`light_shares.mjs`). This reads the ball's part of them into the layout of the globe's still light, by
longitude and latitude about its axis, so that the side a candle lit goes dark and does not turn with
the map. `globe_lift.py` says where on the sheet each point of the ball is.
"""
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

lift, lights, out = sys.argv[1:4]
z = np.load(lift)
where, ok = z["where"], z["okb"]
H, W = ok.shape
SIZE = (256, 128)

files = json.load(open(os.path.join(lights, "index.json")))["bake/scans.webp"]
pictures = {"rest": files["rest"], **files["shares"]}


def lin(v):
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def enc(v):
    v = np.clip(v, 0, 1)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055)


for name, file in pictures.items():
    sheet = lin(np.asarray(Image.open(os.path.join(lights, file)).convert("RGB"), np.float64) / 255)
    h, w = sheet.shape[:2]
    at = [(1 - where[..., 1]) * h - 0.5, where[..., 0] * w - 0.5]  # the sheet's v runs up, a picture's rows down
    ball = np.stack([map_coordinates(sheet[..., c], at, order=1, mode="nearest") for c in range(3)], -1)
    # the scan's texture is cut in pieces, and a share is coarse enough to show their edges: smooth over them
    seen = gaussian_filter(ok.astype(float), 14, mode=("nearest", "wrap"))
    ball = np.stack([gaussian_filter(ball[..., c] * ok, 14, mode=("nearest", "wrap")) for c in range(3)], -1)
    ball /= np.maximum(seen, 1e-6)[..., None]
    img = Image.fromarray((enc(ball) * 255 + 0.5).astype("uint8")).resize(SIZE, Image.LANCZOS)
    path = os.path.join(out, f"light-{name}.webp")
    img.save(path, quality=90, method=6)
    print(name, os.path.getsize(path), "mean", np.round(ball.mean((0, 1)), 3))
