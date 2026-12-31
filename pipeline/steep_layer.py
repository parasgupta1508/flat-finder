"""Steep ground as a see-through picture, from the Copernicus height model in facts.npz.

  uv run --with numpy --with pyproj --with scipy --with pillow python steep_layer.py -> web/public/data/gov/steep.webp
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from pyproj import Transformer

HERE = Path(__file__).parent
f = np.load(HERE / "cache/gov/facts.npz")
s, x0, y1, c = f["slope"], float(f["x0"]), float(f["y1"]), float(f["cell"])
W, E, S, N, w, h = 77.729, 78.355, 30.054, 30.594, 1800, 1800   # same frame as height.webp
m = lambda lat: np.log(np.tan(np.pi / 4 + np.radians(lat) / 2))
lat = np.degrees(2 * np.arctan(np.exp(np.linspace(m(N), m(S), h))) - np.pi / 2)
lon = np.linspace(W, E, w)
X, Y = Transformer.from_crs(4326, 32643, always_xy=True).transform(*np.meshgrid(lon, lat))
col, row = ((X - x0) / c).astype(int), ((y1 - Y) / c).astype(int)
ok = (row >= 0) & (row < s.shape[0]) & (col >= 0) & (col < s.shape[1])
v = np.where(ok, s[row.clip(0, s.shape[0] - 1), col.clip(0, s.shape[1] - 1)], 0)
rgba = np.zeros((h, w, 4), "uint8")
for lo, colour in ((15, (245, 190, 80, 150)), (25, (235, 120, 50, 180)), (35, (190, 40, 40, 200))):
    rgba[v >= lo] = colour
o = HERE.parent / "web/public/data/gov/steep.webp"
Image.fromarray(rgba).save(o, quality=70, method=4)
print(o.stat().st_size // 1024, "KB;", {k: f"{(v >= k).mean():.0%}" for k in (15, 25, 35)})
