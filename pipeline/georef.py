"""Place a scanned/plotted government map on the earth by matching its rivers and roads to OpenStreetMap.

The sheets print no coordinates. They are drawn north-up at a printed scale, so only the scale, a small rotation
and the position are unknown. Those are found by correlation, then refined to an affine fit on nearest road/river points.
"""
import json
import pathlib

import numpy as np
from pyproj import Transformer
from scipy import ndimage as ndi
from scipy.signal import fftconvolve
from scipy.spatial import cKDTree

ROOT = pathlib.Path(__file__).parent
TO = Transformer.from_crs(4326, 32643, always_xy=True)
BACK = Transformer.from_crs(32643, 4326, always_xy=True)


def osm_points(city, name, pick, step=15.0):
    """Points every `step` metres along OSM ways that pass `pick(tags)`."""
    out = []
    for el in json.loads((ROOT / "cache" / "osm" / city / f"{name}.json").read_text(encoding="utf-8"))["elements"]:
        if not pick(el.get("tags") or {}):
            continue
        for g in [el.get("geometry")] + [m.get("geometry") for m in el.get("members") or []]:
            if not g or len(g) < 2:
                continue
            x, y = TO.transform([p["lon"] for p in g], [p["lat"] for p in g])
            x, y = np.array(x), np.array(y)
            d = np.r_[0, np.cumsum(np.hypot(np.diff(x), np.diff(y)))]
            s = np.arange(0, d[-1], step)
            out.append(np.c_[np.interp(s, d, x), np.interp(s, d, y)])
    return np.concatenate(out)


def grid(pts, x0, y0, w, h, cell, blur):
    g = np.zeros((h, w), np.float32)
    c, r = ((pts[:, 0] - x0) / cell).astype(int), ((pts[:, 1] - y0) / cell).astype(int)
    ok = (c >= 0) & (c < w) & (r >= 0) & (r < h)
    g[r[ok], c[ok]] = 1
    return ndi.gaussian_filter(g, blur)


def coarse(src, dst, scales, angles, cell=60.0, blur=1.5):
    """src: map points (x right, y up, any unit). Returns best (score, scale, angle, tx, ty): dst = scale*R*src + t."""
    x0, y0 = dst.min(0) - 3000
    w, h = ((dst.max(0) + 3000 - [x0, y0]) / cell).astype(int)
    D = grid(dst, x0, y0, w, h, cell, blur)
    D -= D.mean()
    best = []
    for s in scales:
        for a in angles:
            R = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
            q = s * src @ R.T
            m = q.min(0)
            sw, sh = ((q.max(0) - m) / cell).astype(int) + 1
            if sw > w * 1.3 or sh > h * 1.3 or min(sw, sh) < 20:
                continue
            S = grid(q, m[0], m[1], sw, sh, cell, blur)
            S -= S.mean()
            cc = fftconvolve(D, S[::-1, ::-1], mode="full")
            i, j = np.unravel_index(cc.argmax(), cc.shape)
            best.append((float(cc.max() / (np.linalg.norm(S) * np.linalg.norm(D) ** 0)), s, a, x0 + (j - sw + 1) * cell - m[0], y0 + (i - sh + 1) * cell - m[1]))
    return sorted(best, reverse=True)[:5]


def refine(src, dst, s, a, tx, ty, radii=(400, 250, 150, 100, 70, 50, 50, 50)):
    """Iterative closest point with a robust affine fit. Returns A (2x3) and residuals in metres."""
    R = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
    A = np.c_[s * R, [tx, ty]]
    tree, one = cKDTree(dst), np.c_[src, np.ones(len(src))]
    for i, r in enumerate(radii):
        for _ in range(6):
            q = one @ A.T
            d, k = tree.query(q, distance_upper_bound=r)
            ok = np.isfinite(d)
            if ok.sum() < 50:
                return A, None, 0.0
            if i < 4:  # similarity first: keeps the sheet's shape while still far off
                P, Q = src[ok], dst[k[ok]]
                pm, qm = P.mean(0), Q.mean(0)
                U, S, Vt = np.linalg.svd((Q - qm).T @ (P - pm))
                Rr = U @ np.diag([1, np.sign(np.linalg.det(U @ Vt))]) @ Vt
                sc = (S * [1, np.sign(np.linalg.det(U @ Vt))]).sum() / ((P - pm) ** 2).sum()
                A = np.c_[sc * Rr, qm - sc * Rr @ pm]
            else:
                A = np.linalg.lstsq(one[ok], dst[k[ok]], rcond=None)[0].T
    d, _ = tree.query(one @ A.T)
    return A, np.percentile(d, [50, 75, 90]), float((d < 40).mean())
