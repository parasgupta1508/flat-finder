"""Government plan overlays plus height, slope, river and forest facts for every point of the region.

usage: PYTHONUTF8=1 uv run --with numpy --with scipy --with pyproj --with pillow --with rasterio python gov_layers.py dehradun [plans] [pictures] [terrain]
Inputs (cache/, not committed): plan sheets rendered to PNG, their affine fits, Copernicus DEM tiles, OSM land files.
Outputs: web/public/data/gov/*.webp, lookup-a.png, lookup-b.png, land.geojson, gov.json; cache/gov/facts.npz for build_homes.py
"""
import json
import pathlib
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer
from scipy import ndimage as ndi

import georef

Image.MAX_IMAGE_PIXELS = None
ROOT = pathlib.Path(__file__).parent
GOV, OSM = ROOT / "cache" / "gov", ROOT / "cache" / "osm" / "dehradun"
OUT = ROOT.parent / "web" / "public" / "data" / "gov"
CELL = 25.0  # metres, UTM 43N analysis grid
TOM = Transformer.from_crs(4326, 3857, always_xy=True)
FROMM = Transformer.from_crs(3857, 32643, always_xy=True)

# value stored in the lookup -> label shown on the site
Z41 = ["", "Built-up residential", "Residential (some mixed use)", "Affordable housing", "Commercial", "Industrial", "Public or semi-public",
       "Central government institute", "Park, playground or open space", "Water body", "Agriculture, green belt or eco-sensitive", "Transit zone, mixed use"]
Z31 = ["", "Residential", "Mixed use", "Commercial", "Industrial", "Public or semi-public", "Recreation", "Agriculture", "Orchard or plantation",
       "Forest or tea garden", "River or stream", "Covered by the separate Dehradun city plan", "Covered by the separate Haridwar-Rishikesh plan", "Read the detailed sector sheet"]
# colour, tolerance, share of pixels in a 60 m window that counts as "this zone"
C41 = {1: ((221, 144, 97), 26, .22), 2: ((242, 219, 107), 34, .22), 3: ((247, 180, 98), 12, .45), 6: ((200, 97, 112), 34, .20), 7: ((225, 140, 179), 26, .22), 8: ((114, 160, 95), 32, .22), 9: ((170, 210, 233), 14, .5)}
C31 = {1: ((255, 191, 0), 40, .05), 2: ((255, 170, 100), 25, .05), 3: ((0, 0, 255), 60, .12), 4: ((138, 0, 184), 50, .06), 5: ((255, 63, 0), 45, .05), 6: ((110, 220, 70), 30, .45), 7: ((63, 255, 0), 60, .05), 8: ((191, 255, 0), 45, .05), 9: ((37, 149, 0), 45, .03), 10: ((0, 191, 255), 45, .45)}


def elements(name):
    return json.loads((OSM / f"{name}.json").read_text(encoding="utf-8"))["elements"]


def rings(el):
    """Closed outer rings and holes of a way or multipolygon as lon/lat lists."""
    if el["type"] == "way":
        g = [(p["lon"], p["lat"]) for p in el.get("geometry") or []]
        return ([g] if len(g) > 3 and g[0] == g[-1] else []), []
    sides = {"outer": [], "inner": []}
    for m in el.get("members", []):
        if m.get("geometry"):
            sides["inner" if m.get("role") == "inner" else "outer"].append([(p["lon"], p["lat"]) for p in m["geometry"]])
    out = {}
    for side, parts in sides.items():
        done = []
        while parts:
            r = parts.pop()
            while r[0] != r[-1]:
                k = next((i for i, q in enumerate(parts) if r[-1] in (q[0], q[-1])), None)
                if k is None:
                    break
                q = parts.pop(k)
                r = r + (q if q[0] == r[-1] else q[::-1])[1:]
            if len(r) > 3 and r[0] == r[-1]:
                done.append(r)
        out[side] = done
    return out["outer"], out["inner"]


class Region:
    def __init__(self, bbox):
        s, w, n, e = bbox
        x, y = georef.TO.transform([w, e, w, e], [s, s, n, n])
        self.x0, self.y1 = min(x), max(y)
        self.w, self.h = int((max(x) - self.x0) / CELL), int((self.y1 - min(y)) / CELL)
        self.bbox = bbox

    def px(self, ring):
        x, y = georef.TO.transform([p[0] for p in ring], [p[1] for p in ring])
        return list(zip((np.array(x) - self.x0) / CELL, (self.y1 - np.array(y)) / CELL))

    def fill(self, els):
        im = Image.new("L", (self.w, self.h))
        d = ImageDraw.Draw(im)
        for el in els:
            outer, inner = rings(el)
            for r in outer:
                d.polygon(self.px(r), fill=1)
            for r in inner:
                d.polygon(self.px(r), fill=0)
        return np.array(im) > 0

    def lines(self, els):
        im = Image.new("L", (self.w, self.h))
        d = ImageDraw.Draw(im)
        for el in els:
            if el.get("geometry"):
                d.line(self.px([(p["lon"], p["lat"]) for p in el["geometry"]]), fill=1)
        return np.array(im) > 0

    def dem(self):
        import rasterio
        from rasterio.warp import Resampling, reproject
        out = np.full((self.h, self.w), np.nan, np.float32)
        tr = rasterio.transform.from_origin(self.x0, self.y1, CELL, CELL)
        for f in sorted((GOV / "dem").glob("*.tif")):
            with rasterio.open(f) as src:
                part = np.full_like(out, np.nan)
                reproject(rasterio.band(src, 1), part, dst_transform=tr, dst_crs="EPSG:32643", dst_nodata=np.nan, resampling=Resampling.bilinear)
            out = np.where(np.isnan(out), part, out)
        return out


def sheet_px(A, x, y):
    """UTM metres -> (column, row) on a plan sheet."""
    M = np.linalg.inv(np.vstack([A, [0, 0, 1]]))
    return M[0, 0] * x + M[0, 1] * y + M[0, 2], -(M[1, 0] * x + M[1, 1] * y + M[1, 2])


ROUGH = {"Thano"}  # drawn like a sketch: right at the main junction, up to about 200 m off elsewhere
SPARSE = {7: 3, 8: 3, 9: 4}  # 2031 green zones are loose symbols, so they need a wider look


def half(m):
    """Average 2x2 blocks: a quarter of the work, same shares."""
    h, w = m.shape[0] // 2 * 2, m.shape[1] // 2 * 2
    m = m[:h, :w]
    return (m[::2, ::2] + m[1::2, ::2] + m[::2, 1::2] + m[1::2, 1::2]) / 4


def close_gaps(zone, ok, reach=3):
    """Give roads and hatch gaps the zone next to them, up to 75 m away."""
    d, (i, j) = ndi.distance_transform_edt(zone == 0, return_indices=True)
    return np.where(ok & (d <= reach), zone[i, j], zone).astype(np.uint8)


def read_zones(img, A, colours, reg, frame, window=60.0, sparse={}):
    """Land-use zone per grid cell: the legend colour with the largest share, relative to how dense its hatch is."""
    res = np.sqrt(abs(np.linalg.det(np.array(A)[:, :2])))
    k = window / res / 2
    gx, gy = np.meshgrid(self_x(reg), self_y(reg))
    c, r = sheet_px(A, gx, gy)
    x0, y0, x1, y1 = frame
    ok = (c >= x0) & (c < x1) & (r >= y0) & (r < y1)
    ci, ri = np.clip(c / 2, 0, img.shape[1] // 2 - 1).astype(int), np.clip(r / 2, 0, img.shape[0] // 2 - 1).astype(int)
    best, zone = np.ones((reg.h, reg.w), np.float32), np.zeros((reg.h, reg.w), np.uint8)
    for z, (col, tol, need) in colours.items():
        m = picked(img, np.abs(SHADES - np.array(col)).max(1) <= tol)
        s = ndi.uniform_filter(half(m), max(3, int(k * sparse.get(z, 1))))[ri, ci] / need * ok
        if z in sparse:
            s = np.minimum(s, 1.5)  # a wide look must not win over a solid zone
        up = s > best
        best[up], zone[up] = s[up], z
    return zone, ok, ci, ri


SHADES = np.stack(np.meshgrid(*[np.arange(64) * 4 + 2] * 3, indexing="ij"), -1).reshape(-1, 3).astype(np.int16)  # every colour, in steps of 4
_shade = {}


def picked(img, table):
    """1.0 where the pixel's colour is marked in `table`; one table lookup is far faster than comparing colours."""
    if _shade.get("of") is not img:
        q = (img >> 2).astype(np.int32)
        _shade.update(of=img, idx=q[..., 0] * 4096 + q[..., 1] * 64 + q[..., 2])
    return table.astype(np.float32)[_shade["idx"]]


def self_x(reg):
    return reg.x0 + (np.arange(reg.w) + .5) * CELL


def self_y(reg):
    return reg.y1 - (np.arange(reg.h) + .5) * CELL


def merc_grid(bbox, width):
    s, w, n, e = bbox
    (x0, x1), (y0, y1) = TOM.transform([w, e], [s, n])
    height = round(width * (y1 - y0) / (x1 - x0))
    X, Y = np.meshgrid(x0 + (np.arange(width) + .5) * (x1 - x0) / width, y1 - (np.arange(height) + .5) * (y1 - y0) / height)
    return FROMM.transform(X, Y)


def corners(b):
    s, w, n, e = b
    return [[w, n], [e, n], [e, s], [w, s]]


POOL = ThreadPoolExecutor(4)
JOBS = []


def overlay(img, A, frame, bbox, width, name):
    if (OUT / f"{name}.webp").exists() and "pictures" not in sys.argv:  # slow, and only changes when a fit changes
        return {"url": f"gov/{name}.webp", "coordinates": corners(bbox)}
    JOBS.append(POOL.submit(warp, img, np.array(A), frame, bbox, width, name))
    return {"url": f"gov/{name}.webp", "coordinates": corners(bbox)}


def warp(img, A, frame, bbox, width, name):
    """Warp a sheet to web mercator; white paper becomes see-through."""
    x, y = merc_grid(bbox, width)
    c, r = sheet_px(A, x, y)
    x0, y0, x1, y1 = frame
    ok = (c >= x0) & (c < x1) & (r >= y0) & (r < y1)
    out = np.zeros((*c.shape, 4), np.uint8)
    for ch in range(3):
        out[..., ch] = ndi.map_coordinates(img[..., ch], [r, c], order=1, mode="nearest")
    ink = 255 - out[..., :3].min(2).astype(int)
    out[..., 3] = np.where(ok, np.clip(ink * 5 - 60, 0, 255), 0)
    Image.fromarray(out).save(OUT / f"{name}.webp", quality=72, method=3)


def frame_bbox(A, frame):
    x0, y0, x1, y1 = frame
    P = np.array([[x0, -y0, 1], [x1, -y0, 1], [x0, -y1, 1], [x1, -y1, 1]]) @ np.array(A).T
    lon, lat = georef.BACK.transform(P[:, 0], P[:, 1])
    return [round(v, 5) for v in (min(lat), min(lon), max(lat), max(lon))]


def flood_hint(dist, above, bed, dstream, astream):
    """Our own estimate, not an official flood zone. 3 = river bed, 2 = close and low, 1 = near or fairly low, 0 = none."""
    f = np.zeros(dist.shape, np.uint8)
    f[((dist < 500) & (above < 10)) | ((dstream < 60) & (astream < 4))] = 1
    f[(dist < 200) & (above < 6)] = 2
    f[bed] = 3
    return f


def nearest(mask, z):
    """Distance to the nearest marked cell and height above it."""
    d, (i, j) = ndi.distance_transform_edt(~mask, return_indices=True)
    return d * CELL, z - ndi.minimum_filter(z, 3)[i, j]


def region(city):
    cfg = json.loads((ROOT.parent / "data" / "cities.json").read_text(encoding="utf-8"))[city]
    return cfg, Region(cfg["bbox"])


def plans(city):
    """Stage 1: read the zones off the plan sheets and warp the pictures."""
    OUT.mkdir(parents=True, exist_ok=True)
    cfg, reg = region(city)
    load = lambda f: np.array(Image.open(GOV / f).convert("RGB"))
    info = {"zones2041": Z41, "zones2031": Z31, "overlays": {}}

    img = load("hi_2041.png"); A = np.load(GOV / "A_2041.npy"); fr = (80, 480, 5900, 5330)
    z41, ok, ci, ri = read_zones(img, A, C41, reg, fr)
    share = lambda m, k: ndi.uniform_filter(half(m), k)[ri, ci]
    i = SHADES[None]
    blue = (i[..., 2] - i[..., 0] > 22) & (i[..., 2] > 120) & (i[..., 0] < 215)
    purple = (i[..., 0] - i[..., 1] > 14) & (i[..., 2] - i[..., 1] > 14) & (abs(i[..., 0] - i[..., 2]) < 28)
    pale = (i[..., 1] - i[..., 2] > 14) & (i[..., 1] >= i[..., 0] - 2) & (i.min(2) > 95)
    dark = i.max(2) < 125
    blue, purple, pale, dark = (picked(img, m[0]) for m in (blue, purple, pale, dark))
    left = ok & (z41 == 0)
    for z, m, need in ((4, blue, .16), (5, purple, .12), (11, dark, .22), (10, pale, .035)):
        hit = left & (z41 == 0) & (share(m, 15 if z == 10 else 7) > need)
        z41[hit] = z
    z41 = close_gaps(z41, ok)
    info["overlays"]["plan2041"] = overlay(img, A, fr, frame_bbox(A, fr), 4096, "plan2041")

    img = load("hi_2031.png"); A = np.load(GOV / "A_2031.npy"); fr = (560, 30, 6500, 5060)
    z31, ok, ci, ri = read_zones(img, A, C31, reg, fr, 150, SPARSE)
    # the city plan area is hatched in pink, the Haridwar-Rishikesh plan area in thin grey lines
    pink = ndi.uniform_filter(picked(img, (SHADES[:, 0] - SHADES[:, 1] > 25) & (SHADES[:, 2] - SHADES[:, 1] > 25)), 21)[ci * 0 + ri * 2, ci * 2]
    z31[ok & (pink > .10) & ~np.isin(z31, (4, 10))] = 11
    black = ndi.uniform_filter(half(picked(img, SHADES.max(1) < 60)), 15)[ri, ci]
    z31[ok & (black > .045) & ~np.isin(z31, (10, 11))] = 13  # black strokes: zoned on a sector sheet instead
    z31 = close_gaps(z31, ok)
    b = frame_bbox(A, fr); bb = cfg["bbox"]; b = [max(b[0], bb[0] - .05), max(b[1], bb[1] - .05), min(b[2], bb[2] + .05), min(b[3], bb[3] + .05)]
    info["overlays"]["plan2031"] = overlay(img, A, fr, b, 4096, "plan2031")
    src31 = np.where(z31 > 0, 1, 0).astype(np.uint8)
    for n, A in json.loads((GOV / "sheets.json").read_text()).items():
        img = load(f"sheet_{n}.png"); fr = (100, 100, int(img.shape[1] * .765), img.shape[0] - 100)
        z, ok, _, _ = read_zones(img, A, C31, reg, fr, 60, SPARSE)
        z = close_gaps(z, ok)
        z31[z > 0], src31[z > 0] = z[z > 0], 3 if n in ROUGH else 2
        info["overlays"]["sheet-" + n.split("-")[0].lower()] = overlay(img, A, fr, frame_bbox(A, fr), 2200, "sheet-" + n.split("-")[0].lower())

    for j in JOBS:
        j.result()
    np.savez_compressed(GOV / "zones.npz", z41=z41, z31=z31, src31=src31)
    (GOV / "plans.json").write_text(json.dumps(info), encoding="utf-8")


def terrain(city):
    """Stage 2: height, slope, rivers, forest, and the files the page reads."""
    cfg, reg = region(city)
    Z = np.load(GOV / "zones.npz")
    z41, z31, src31 = Z["z41"], Z["z31"], Z["src31"]
    info = json.loads((GOV / "plans.json").read_text(encoding="utf-8"))
    z = reg.dem()
    gy, gx = np.gradient(ndi.gaussian_filter(z, 1), CELL)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    water, forest, reserved = elements("land_water"), elements("land_forest"), elements("land_reserved")
    tag = lambda e, k: (e.get("tags") or {}).get(k)
    river = reg.lines([e for e in water if tag(e, "waterway") == "river"])
    lake = reg.fill([e for e in water if tag(e, "natural") == "water"])
    bed = lake | (ndi.binary_opening(z31 == 10, iterations=1)) | (z41 == 9) & ndi.binary_dilation(river | lake, iterations=8)
    dist, above = nearest(river | bed, z)
    dstream, astream = nearest(reg.lines([e for e in water if tag(e, "waterway") in ("stream", "canal", "drain")]), z)
    flood = flood_hint(dist, above, bed, dstream, astream)
    prot = [e for e in forest if tag(e, "boundary") or tag(e, "leisure") == "nature_reserve"]
    wood = reg.fill([e for e in forest if e not in prot])
    protected, res = reg.fill(prot), reg.fill(reserved)
    np.savez_compressed(GOV / "facts.npz", x0=reg.x0, y1=reg.y1, cell=CELL, z=z, slope=slope, z41=z41, z31=z31, src31=src31, dist=np.minimum(dist, 60000), above=above, dstream=dstream, flood=flood, wood=wood, protected=protected, reserved=res)

    # lookup tiles the page reads when someone clicks any point
    x, y = merc_grid(cfg["bbox"], 1200)
    c, r = np.clip(((x - reg.x0) / CELL).astype(int), 0, reg.w - 1), np.clip(((reg.y1 - y) / CELL).astype(int), 0, reg.h - 1)
    e = np.nan_to_num(z)[r, c].round().astype(int)
    Image.fromarray(np.dstack([e >> 8, e & 255, (z31 * 16 + z41)[r, c]]).astype(np.uint8)).save(OUT / "lookup-a.png", optimize=True)
    flags = flood + 4 * wood + 8 * protected + 16 * res + 32 * (src31 == 2) + 64 * (src31 == 3)
    Image.fromarray(np.dstack([np.minimum(dist / 20, 255)[r, c], np.clip(slope * 4, 0, 255)[r, c], flags[r, c]]).astype(np.uint8)).save(OUT / "lookup-b.png", optimize=True)
    info["lookup"] = {"bbox": cfg["bbox"], "size": [x.shape[1], x.shape[0]]}

    # height picture: green lowland to brown and white hills, with shading
    ramp = np.array([[300, 92, 138, 84], [450, 150, 178, 104], [600, 214, 206, 134], [800, 214, 170, 104], [1200, 168, 118, 80], [1800, 150, 120, 110], [2400, 240, 240, 240]], float)
    x, y = merc_grid(cfg["bbox"], 1800)
    at = [(reg.y1 - y) / CELL - .5, (x - reg.x0) / CELL - .5]
    ez = ndi.map_coordinates(np.nan_to_num(z), at, order=1, mode="nearest")
    shade = (np.cos(np.arctan(np.hypot(gx, gy))) * .7 + .7 * (gx * .7 + gy * .7) / np.sqrt(1 + gx ** 2 + gy ** 2))
    sh = np.clip(ndi.map_coordinates(np.nan_to_num(shade), at, order=1, mode="nearest") * .55 + .62, .45, 1.15)
    rgb = np.dstack([np.interp(ez, ramp[:, 0], ramp[:, k]) * sh for k in (1, 2, 3)])
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(OUT / "height.webp", quality=70)
    info["overlays"]["height"] = {"url": "gov/height.webp", "coordinates": corners(cfg["bbox"])}
    fl = ndi.zoom(flood, 1)[np.clip(at[0].round().astype(int), 0, reg.h - 1), np.clip(at[1].round().astype(int), 0, reg.w - 1)]
    pal = np.array([[0, 0, 0, 0], [120, 190, 240, 90], [40, 120, 230, 140], [20, 60, 170, 190]], np.uint8)
    Image.fromarray(pal[fl]).save(OUT / "flood.webp", quality=80)
    info["overlays"]["flood"] = {"url": "gov/flood.webp", "coordinates": corners(cfg["bbox"])}

    feats = []
    for kind, els in (("protected", prot), ("forest", [e for e in forest if e not in prot]), ("reserved", reserved), ("water", [e for e in water if tag(e, "natural") == "water"])):
        for el in els:
            for ring in rings(el)[0]:
                P = simplify(ring, .00012 if kind != "protected" else .0002)
                if len(P) > 3:
                    feats.append({"type": "Feature", "properties": {"kind": kind, "name": tag(el, "name:en") or tag(el, "name")}, "geometry": {"type": "Polygon", "coordinates": [P]}})
    for el in water:
        if tag(el, "waterway") in ("river", "stream") and el.get("geometry"):
            feats.append({"type": "Feature", "properties": {"kind": tag(el, "waterway"), "name": tag(el, "name:en") or tag(el, "name")}, "geometry": {"type": "LineString", "coordinates": simplify([(p["lon"], p["lat"]) for p in el["geometry"]], .00012)}})
    (OUT / "land.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": feats}, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    (OUT / "gov.json").write_text(json.dumps(info, separators=(",", ":")), encoding="utf-8")
    pc = lambda a, names: {names[k]: f"{(a == k).mean():.1%}" for k in range(1, len(names)) if (a == k).any()}
    print("2041", pc(z41, Z41)); print("2031", pc(z31, Z31)); print("flood hint", [f"{(flood == k).mean():.1%}" for k in range(4)], "wood", f"{wood.mean():.1%}", "protected", f"{protected.mean():.1%}", "reserved", f"{res.mean():.2%}")
    for f in sorted(OUT.iterdir()):
        print(f.name, f.stat().st_size // 1024, "KB")


def simplify(P, tol):
    """Douglas-Peucker, iterative."""
    P = np.asarray(P, float)
    keep = np.zeros(len(P), bool); keep[[0, -1]] = True
    stack = [(0, len(P) - 1)]
    if len(P) > 3 and (P[0] == P[-1]).all():
        m = int(np.hypot(*(P - P[0]).T).argmax()); keep[m] = True; stack = [(0, m), (m, len(P) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        d = P[b] - P[a]; q = P[a + 1:b] - P[a]; n = np.hypot(*d)
        h = np.abs(d[0] * q[:, 1] - d[1] * q[:, 0]) / n if n else np.hypot(*q.T)
        k = int(h.argmax())
        if h[k] > tol:
            k += a + 1; keep[k] = True; stack += [(a, k), (k, b)]
    return [[round(float(u), 5), round(float(v), 5)] for u, v in P[keep]]


if __name__ == "__main__":
    todo = sys.argv[2:] or ["plans", "terrain"]
    for stage in (plans, terrain):
        if stage.__name__ in todo:
            stage(sys.argv[1])
