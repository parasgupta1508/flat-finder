"""Planning facts for any point, and the 500 m grid behind "Target areas": web/public/data/gov/grid.json.

Used by build_finder.py, which knows the plot prices. Needs cache/gov/facts.npz (gov_layers.py), upcoming.geojson (upcoming.py) and extra.geojson (osm_extra.py).
"""
import json, math, statistics
from pathlib import Path

import numpy as np
from pyproj import Transformer
from scipy import ndimage

import upcoming as U

HERE = Path(__file__).parent
GOV = HERE.parent / "web/public/data/gov"
# the plan's own classes, put into the six groups the page filters by. 2041 first, else the 2031 valley plan.
GROUPS = {"home": ([1, 2, 3, 11], [1, 2]), "shop": ([4], [3]), "work": ([5], [4]), "public": ([6, 7], [5]), "farm": ([10], [7, 8]), "open": ([8, 9], [6, 9, 10])}
SPAN = 20   # 20 cells of 25 m = one 500 m square


class Near:
    """How far a point is from things that raise or lower its use, in metres."""

    def __init__(self, land):
        f = self.f = land.f
        self.cell, self.shape, self.to = float(f["cell"]), f["z"].shape, land.to
        new = json.load(open(GOV / "upcoming.geojson", encoding="utf-8"))["features"]
        extra = json.load(open(GOV / "extra.geojson", encoding="utf-8"))["features"]
        lines = lambda st: [x["geometry"]["coordinates"] for x in new if x["properties"]["status"] in st and x["properties"]["id"] != "rail"]
        of = lambda k: [([x["geometry"]["coordinates"]] if x["geometry"]["type"] == "Point" else x["geometry"]["coordinates"][0] if x["geometry"]["type"] == "Polygon" else x["geometry"]["coordinates"]) for x in extra if x["properties"]["kind"] == k]
        road = [[(p["lon"], p["lat"]) for p in e["geometry"]] for e in U.osm("main_roads")]
        self.d = {k: self.far(v) for k, v in {"road": road, "building": lines({"building"}), "planned": lines({"waiting", "disputed", "planned"}), "power": of("power"), "hospital": of("hospital"),
                                              "school": of("school"), "waste": of("waste"), "industry": of("industry"), "airport": [[(78.1803, 30.1897)]]}.items()}

    def rc(self, lng, lat):
        x, y = self.to.transform(lng, lat)
        return int((float(self.f["y1"]) - y) / self.cell), int((x - float(self.f["x0"])) / self.cell)

    def far(self, shapes):
        m = np.zeros(self.shape, bool)
        for s in shapes:
            rc = [self.rc(*p[:2]) for p in s]
            for (a, b), (c, d) in zip(rc, rc[1:] or rc):
                n = max(abs(a - c), abs(b - d), 1)
                r, q = np.linspace(a, c, n + 1).round().astype(int), np.linspace(b, d, n + 1).round().astype(int)
                ok = (r >= 0) & (r < m.shape[0]) & (q >= 0) & (q < m.shape[1])
                m[r[ok], q[ok]] = True
        return (ndimage.distance_transform_edt(~m) * self.cell).astype("float32")

    def at(self, lat, lng, r):
        """Distances from the point, and the plan's land uses within r metres as shares of the land the plan covers."""
        w, c = self.rc(lng, lat)
        n = max(1, int(r / self.cell))
        if not (n <= w < self.shape[0] - n and n <= c < self.shape[1] - n):
            return {}
        cut = lambda g: g[w - n:w + n + 1, c - n:c + n + 1]
        g = groups(cut(self.f["z41"]), cut(self.f["z31"]), cut(self.f["src31"]))
        known = float((g > 0).mean())
        use = {k: int(round(100 * float((g == i + 1).sum()) / max(1, (g > 0).sum()))) for i, k in enumerate(GROUPS)} if known >= .3 else None
        return {"near": {k: int(round(float(d[w, c]), -1)) for k, d in self.d.items()}, **({"use": {k: v for k, v in use.items() if v}} if use else {})}


def one_voice(plots):
    """One dealer posting 59 plots at the same rate is one opinion on price, not 59."""
    seen = {}
    for x in plots:
        seen.setdefault((x["src"], (x.get("area") or "").split(", ")[0], round(x["rate"], -2)), x)
    return list(seen.values())


def groups(z41, z31, src31):
    z31 = np.where((src31 == 3) | (z31 >= 11), 0, z31)   # a roughly placed sheet is not used
    out = np.zeros(z41.shape, "uint8")
    for i, (a, b) in enumerate(GROUPS.values()):
        out[np.where(z41 > 0, np.isin(z41, a), np.isin(z31, b))] = i + 1
    return out


def grid(land, near, items, areas):
    f, S = land.f, SPAN
    H, W = (n // S for n in near.shape)
    back = Transformer.from_crs(32643, 4326, always_xy=True)
    share = lambda m: (np.asarray(m[:H * S, :W * S], "float32").reshape(H, S, W, S).mean((1, 3)) * 100).round().astype(int)
    mid = lambda g: g[S // 2:H * S:S, S // 2:W * S:S]
    g = groups(f["z41"], f["z31"], f["src31"])
    safe = (f["slope"] < 15) & (f["flood"] < 2) & ~f["wood"] & ~f["protected"] & ~f["reserved"]
    z = np.nan_to_num(f["z"], nan=0.0)
    cols = {"elev": mid(z).round().astype(int), "steep": share(f["slope"] >= 15), "low": share(f["flood"] >= 2), "green": share(f["wood"] | f["protected"] | f["reserved"]), "safe": share(safe),
            "known": share(g > 0), "home": share((g == 1) & safe), "built": share((f["z41"] == 1) & safe), "farm": share((g == 5) & safe), "shop": share((g == 2) & safe), "work": share((g == 3) & safe), "river": mid(f["dist"]).round(-1).astype(int)}
    cols.update({k: mid(d).round(-1).astype(int) for k, d in near.d.items()})
    # how high the hills to the north and north-east stand above the horizon
    small = z[::4, ::4]
    rr, cc = np.mgrid[S // 2:H * S:S, S // 2:W * S:S][:, :H, :W] // 4
    best = np.zeros((H, W))
    for deg in range(-60, 91, 10):
        for d in range(5, 120, 2):
            r, c = (rr - d * math.cos(math.radians(deg))).astype(int), (cc + d * math.sin(math.radians(deg))).astype(int)
            ok = (r >= 0) & (r < small.shape[0]) & (c >= 0) & (c < small.shape[1])
            best = np.maximum(best, np.where(ok, np.degrees(np.arctan2(small[r.clip(0, small.shape[0] - 1), c.clip(0, small.shape[1] - 1)] - small[rr, cc] - 3, d * 100)), 0))
    cols["hills"] = best.round().astype(int)
    ys, xs = np.mgrid[0:H, 0:W]
    X, Y = float(f["x0"]) + (xs + .5) * S * near.cell, float(f["y1"]) - (ys + .5) * S * near.cell
    lng, lat = back.transform(X, Y)
    # asking price: the middle of at least 5 different offers whose place is known to the area or better, within 2 km
    P = [(x["lat"], x["lng"], x["rate"]) for x in one_voice([x for x in items if x["kind"] == "plot" and x.get("rate") and x.get("lat") and not x.get("wide")])]
    pt = np.array(P)
    names = named_places(areas)
    N = np.array([(a[1], a[2]) for a in names])
    keep, rate, count, who = [], [], [], []
    b = json.load(open(GOV / "gov.json", encoding="utf-8"))["lookup"]["bbox"]
    for i in range(H * W):
        r, c = divmod(i, W)
        if not (b[0] < lat[r, c] < b[2] and b[1] < lng[r, c] < b[3]) or cols["safe"][r, c] < 5 or cols["elev"][r, c] < 100:
            continue
        k = 111.3 * math.cos(math.radians(lat[r, c]))
        d = np.hypot((pt[:, 0] - lat[r, c]) * 110.9, (pt[:, 1] - lng[r, c]) * k)
        near_by = pt[d < 2, 2]
        dn = np.hypot((N[:, 0] - lat[r, c]) * 110.9, (N[:, 1] - lng[r, c]) * k)
        keep.append((r, c)), count.append(len(near_by)), rate.append(int(np.median(near_by)) if len(near_by) >= 5 else 0)
        who.append(int(dn.argmin()) if dn.min() < 3 else -1)
    used = sorted(set(who) - {-1})
    at = {n: i for i, n in enumerate(used)}
    rc = tuple(np.array(keep).T)
    out = {"step": 500, "names": [[names[n][0], round(names[n][1], 4), round(names[n][2], 4)] for n in used], "row": rc[0].tolist(), "col": rc[1].tolist(),
           "lat": [round(float(v), 4) for v in lat[rc]], "lng": [round(float(v), 4) for v in lng[rc]], "name": [at.get(w, -1) for w in who], "rate": rate, "plots": count, **{k: v[rc].tolist() for k, v in cols.items()}}
    (GOV / "grid.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("grid", len(keep), "squares,", len(used), "names,", (GOV / "grid.json").stat().st_size // 1024, "KB")


def named_places(areas):
    """Listing areas first, then OpenStreetMap towns and villages where no listing area is near."""
    km = lambda a, b: math.hypot((a[1] - b[1]) * 110.9, (a[2] - b[2]) * 96)
    out = [(k, *v) for k, v in areas.items()]
    for e in U.osm("names"):
        t = e["tags"]
        p = e if "lat" in e else e.get("center")
        if t.get("place") in ("town", "village", "suburb") and p:
            n = (t.get("name:en") or t["name"], p["lat"], p["lon"])
            if n[0].isascii() and all(km(n, o) > .7 for o in out):
                out.append(n)
    return out
