"""Outlines of societies and colonies for the map -> web/public/data/societies.json

usage: python societies.py [fetch]        after approved.py. Needs --with shapely --with networkx

How an outline is found, best first ("how" in the output):
  drawn  OpenStreetMap has the society's own outline
  lanes  our estimate: the lanes that can only be reached through one entrance, plus one plot's depth on each side
  size   a circle of the official or advertised acres round the known point: true size, unknown shape
  point  only the point is known
"""
import json, math, pathlib, re, subprocess, sys, collections
import networkx as nx
from shapely.geometry import LineString, Point, Polygon, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree

HERE = pathlib.Path(__file__).parent; RAW = HERE / "cache/osm2"; WEB = HERE.parent / "web/public/data"
KX, KY = 96100.0, 111320.0
xy = lambda lng, lat: ((lng - 78) * KX, (lat - 30.3) * KY)
back = lambda x, y: [round(x / KX + 78, 5), round(y / KY + 30.3, 5)]
ACRE = 4046.86
MAIN = {"trunk", "primary", "secondary", "tertiary", "unclassified"}
BOXES = {"1": "30.33,78.00,30.40,78.08", "2": "30.33,78.08,30.40,78.17", "3": "30.27,78.00,30.33,78.07", "4": "30.27,78.07,30.33,78.17", "5": "30.40,78.00,30.47,78.17"}
ROADS = "way[highway~'^(residential|service|living_street|unclassified|tertiary|secondary|primary|trunk|track)$']({b});"
SOLID = "node[barrier~'gate|lift_gate']({b});way[barrier~'wall|fence']({b});way[building]({b});"
BIG = "30.05,77.70,30.52,78.35"
# places the street map knows only by a bus stop or a sign: name, a point on its lanes
EXTRA = [("Pleasant Valley", 30.3842347, 78.0923051, "Rajpur Road", "named by the bus stop at its gate in OpenStreetMap")]

def fetch():
    import time
    RAW.mkdir(parents=True, exist_ok=True)
    jobs = [(f"r{k}", ROADS.format(b=b)) for k, b in BOXES.items()] + [(f"g{k}", SOLID.format(b=b)) for k, b in list(BOXES.items())[:4]] + [("gated", f"way[landuse=residential]({BIG});")]
    for name, q in jobs:
        for wait in (0, 30, 60):
            time.sleep(wait)
            subprocess.run(["curl", "-s", "-m", "90", "-H", "Accept: */*", "-A", "flat-finder-layers/1.0", "--data-urlencode", f"data=[out:json][timeout:80];({q});out geom;", "https://overpass-api.de/api/interpreter", "-o", str(RAW / f"{name}.new")], check=False)
            p = RAW / f"{name}.new"
            if p.exists() and p.read_bytes()[:1] == b"{": p.replace(RAW / f"{name}.json"); break
        else: print("not fetched", name)

load = lambda p: (lambda d: d if isinstance(d, list) else d["elements"])(json.loads(pathlib.Path(p).read_text(encoding="utf-8")))
key = lambda s: re.sub(r"[^a-z0-9]", "", re.sub(r"(?i)\b(phase|ph)[\s-]*\w+$|\b(the|society|apartments?|project)\b", "", s or "").lower())

def street_tree():
    """The street net as a tree of parts joined by single roads, rooted in the main roads."""
    ways = {}
    for f in [RAW / f"r{k}.json" for k in BOXES] + [HERE / f"cache/osm/dehradun/{n}.json" for n in ("small_a", "small_b", "land_roads")]:
        for w in load(f):
            if w["type"] == "way" and w.get("tags", {}).get("highway") in MAIN | {"residential", "service", "living_street"}: ways[w["id"]] = w
    G = nx.Graph(); pos = {}; core = set(); lane = {}
    for w in ways.values():
        ids, g = w["nodes"], w["geometry"]
        for i, p in zip(ids, g): pos[i] = xy(p["lon"], p["lat"])
        nx.add_path(G, ids)
        if w["tags"]["highway"] in MAIN: core.update(ids)
        else:
            for e in zip(ids, ids[1:]): lane[frozenset(e)] = w["tags"]
    core = list(core); G.add_edges_from((("core", c) for c in core)); pos["core"] = (0, 0)
    G = G.subgraph(nx.node_connected_component(G, "core")).copy()
    br = {frozenset(e) for e in nx.bridges(G)}
    H = G.copy(); H.remove_edges_from([tuple(e) for e in br]); part = {}
    for i, c in enumerate(nx.connected_components(H)):
        for n in c: part[n] = i
    T = nx.Graph(); T.add_nodes_from(set(part.values()))
    for e in br: a, b = tuple(e); T.add_edge(part[a], part[b])
    root = part["core"]; up = {b: a for a, b in nx.bfs_edges(T, root)}; kids = collections.defaultdict(list)
    for k, v in up.items(): kids[v].append(k)
    nodes = collections.defaultdict(list)
    for n, i in part.items(): nodes[i].append(n)
    return G, pos, lane, part, root, up, kids, nodes, ways

def main():
    if "fetch" in sys.argv: fetch()
    G, pos, lane, part, root, up, kids, nodes, ways = street_tree()
    segs = [(e, LineString([pos[a] for a in e])) for e in map(tuple, lane) if all(n in part for n in e)]
    tree = STRtree([s for _, s in segs])
    solid = [e for k in "1234" for e in load(RAW / f"g{k}.json")]
    blds = [Polygon([xy(p["lon"], p["lat"]) for p in e["geometry"]]) for e in solid if e["type"] == "way" and "building" in e.get("tags", {}) and len(e["geometry"]) > 3]; bt = STRtree(blds)
    gates = [Point(xy(e["lon"], e["lat"])) for e in solid if e["type"] == "node"]; gt = STRtree(gates)
    def below(i):
        out, todo = [], [i]
        while todo: j = todo.pop(); out.append(j); todo += kids[j]
        return out
    memo = {}
    def web(i):
        """Shape of everything behind part i's single entrance."""
        if i in memo: return memo[i]
        ns = {n for j in below(i) for n in nodes[j]}
        if len(ns) > 900: memo[i] = None; return None
        ls = [LineString([pos[a], pos[b]]) for a, b in G.subgraph(ns).edges() if "core" not in (a, b)]
        if not ls: memo[i] = None; return None
        s = unary_union(ls).buffer(28)
        near = [blds[k] for k in bt.query(s) if blds[k].is_valid and blds[k].centroid.within(s)]
        s = unary_union([s, *near]).buffer(22).buffer(-24)
        s = max(s.geoms, key=lambda g: g.area) if s.geom_type == "MultiPolygon" else s
        memo[i] = (Polygon(s.exterior).simplify(3), sum(l.length for l in ls)); return memo[i]
    def lanes(p, acres, flats=False):
        k = tree.nearest(p); e, seg = segs[k]
        if seg.distance(p) > 90: return None
        i = max((part[n] for n in e), key=lambda j: 0 if j == root else 1); best = None
        cap = acres * 2 if acres else 12 if flats else 45; fit = 9
        while i is not None and i != root:
            w = web(i)
            if w is None or w[0].area / ACRE > cap: break
            a = w[0].area / ACRE; f = abs(math.log(a / acres)) if acres else 0
            if w[1] > 120 and a >= max(1, (acres or 0) * .5) and f <= fit: best, fit = w[0], f
            i = up.get(i)
        return best
    def through(p):
        """On a street you can drive through: the nearest lane belongs to the main net."""
        e, seg = segs[tree.nearest(p)]; return seg.distance(p) < 60 and part[e[0]] == root
    # ---- every society with a known point
    fin = json.loads((WEB / "dehradun-finder.json").read_text(encoding="utf-8")); app = json.loads((WEB / "gov/approved.json").read_text(encoding="utf-8")); city = json.loads((WEB / "dehradun.json").read_text(encoding="utf-8"))["societies"]
    S = {}
    def add(name, lat, lng, src, **x):
        k = key(name)
        if len(k) < 4 or not lat or k == "manojkumar": return     # a person, not a society
        s = S.get(k)
        if s and math.dist(xy(s["lng"], s["lat"]), xy(lng, lat)) > 1500: return
        if not s: s = S[k] = {"name": name.strip(), "lat": lat, "lng": lng, "src": []}
        if src not in s["src"]: s["src"].append(src)
        for a, b in x.items():
            if b and not s.get(a): s[a] = b
    for r in app["rows"]:
        if r.get("exact"): add(r["name"], r["lat"], r["lng"], "gov", ap=r["id"], acres=r.get("acres"), area=r.get("area"), type={"Plotted Development": "plots", "Residential/Group Housing": "flats"}.get(r.get("type")))
    for s in city:
        if not s.get("loc_approx"): add(s["name"], s["lat"], s["lng"], "mb", acres=s.get("acres") if (s.get("acres") or 999) < 150 else None, area=s.get("locality"), type="flats" if s["kind"] == "apartment" else "plots" if s["kind"] == "plot" else "villas", url=s.get("url"), units=s.get("units"), status=s.get("status"), by=s.get("developer"), guard=int(any(re.search(r"(?i)^(24.?7 )?security|gated|cctv", a) for a in s.get("amenities") or [])))
    for n, la, ln, area, why in EXTRA: add(n, la, ln, "osm", area=area, note=why)
    drawn = [(w["tags"].get("name"), Polygon([xy(p["lon"], p["lat"]) for p in w["geometry"]])) for w in load(RAW / "gated.json") if len(w.get("geometry", [])) > 3 and w["tags"].get("landuse") == "residential"]
    drawn = [(n, p if p.is_valid else p.buffer(0)) for n, p in drawn]; OK = re.compile(r"(?i)enclave|vihar|colony|appart?ment|residenc|society|valley|villa|green|homes|estate|height|township|vanasthali|awho")
    for n, p in drawn:
        if n and OK.search(n) and p.area / ACRE < 120: c = p.centroid; ln, la = back(c.x, c.y); add(n, la, ln, "osm")
    for h in fin["items"]:
        if h.get("society") and h.get("loc") == "building": add(h["society"], h["lat"], h["lng"], h["src"], area=h.get("area"), type={"flat": "flats", "plot": "plots"}.get(h["kind"]))
    # ---- one society under two names: one name inside the other, close together
    import mdda_plans as MP
    ks = sorted(S, key=lambda k: len(k)); gone = {}
    for i, a in enumerate(ks):
        for b in ks[i + 1:]:
            if len(a) < 7 or a in gone or b in gone or not (a in b): continue
            A, B = S[a], S[b]
            if math.dist(xy(A["lng"], A["lat"]), xy(B["lng"], B["lat"])) > 250: continue
            keep, drop = (a, b) if ("gov" in A["src"], "mb" in A["src"]) >= ("gov" in B["src"], "mb" in B["src"]) else (b, a); K, D = S[keep], S[drop]
            for f, v in D.items():
                if f == "src": K["src"] = [*K["src"], *(x for x in v if x not in K["src"])]
                elif f not in ("name", "lat", "lng", "also") and v and not K.get(f): K[f] = v
            if re.search(r"(?i)tower|road|\bphase", K["name"]) and not re.search(r"(?i)tower|road|\bphase", D["name"]): K["name"], D["name"] = D["name"], K["name"]
            K["also"] = [*K.get("also", []), D["name"], *D.get("also", [])]; gone[drop] = keep
    for k in gone: del S[k]
    print("same society, two names:", [(S[k]["name"], S[k]["also"]) for k in S if S[k].get("also")])
    # ---- the list and the portal spell a name differently: the same adverts name both
    by = {h["id"]: h for h in fin["items"]}; votes = collections.defaultdict(collections.Counter)
    for i, ids_ in app["match"].items():
        for r in ids_:
            k = key((by.get(i) or {}).get("society") or ""); k = gone.get(k, k)
            if k in S: votes[r][k] += 1
    for r in app["rows"]:
        k = votes[r["id"]].most_common(1)[0][0] if votes[r["id"]] else None
        if not k or key(r["name"]) in S or (r.get("lat") and math.dist(xy(r["lng"], r["lat"]), xy(S[k]["lng"], S[k]["lat"])) > 4000): continue
        S[k]["also"] = [*S[k].get("also", []), r["name"]]; print("list name linked:", r["name"], "=", S[k]["name"])
    official = {MP.key(r["name"]): r for r in app["rows"] if r.get("mdda") and r.get("acres")}
    for k, z in S.items():
        o = next((official[MP.key(n)] for n in [z["name"], *z.get("also", [])] if MP.key(n) in official), None)
        if o: z["acres"], z["by_mdda"] = o["acres"], 1
    adv = collections.defaultdict(list)
    for h in fin["items"]:
        if h.get("society"): k = key(h["society"]); adv[gone.get(k, k)].append(h)
    says = re.compile(r"(?i)\bgated|gate ?ed|boundary wall|single entry|24.?7 security|गेटेड")
    ticked = json.loads((HERE / "cache/gated.json").read_text())     # adverts that tick "gated community"
    out = []; how = collections.Counter(); shapes = {}
    for k, s in S.items():
        p = Point(xy(s["lng"], s["lat"])); shp = None; H = "point"
        own = [q for n, q in drawn if q.buffer(15).contains(p) and (q.area / ACRE < 60) and (key(n) == k or (not n and s.get("acres") and .5 < q.area / ACRE / s["acres"] < 2))]
        if own: shp, H = min(own, key=lambda q: q.area), "drawn"
        if shp is None:
            shp = lanes(p, s.get("acres"), s.get("type") == "flats")
            if shp is not None: H = "lanes"
        shapes[k] = (shp, H)
    # ---- outlines that can not be right
    bad = {}
    for k, (q, H) in shapes.items():
        if H != "lanes": continue
        s = S[k]; a, z = q.area / ACRE, s.get("acres"); p = Point(xy(s["lng"], s["lat"]))
        if z and not .62 < a / z < 1.6: bad[k] = "not the stated size"
        elif not z and a > (6 if s.get("type") in ("flats", None) else 20): bad[k] = "too big for one society"
        elif q.distance(p) > 40: bad[k] = "the society's own point is outside"
    live = [k for k, (q, H) in shapes.items() if q is not None and k not in bad]
    for i, a in enumerate(live):
        for b in live[i + 1:]:
            A, B = shapes[a], shapes[b]
            if "lanes" not in (A[1], B[1]) or A[0].intersection(B[0]).area < .5 * min(A[0].area, B[0].area): continue
            sure = [k for k in (a, b) if S[k].get("acres") or shapes[k][1] == "drawn"]
            for k in (a, b):
                if shapes[k][1] == "lanes" and sure != [k]: bad[k] = "two societies on the same lanes"
    print("outlines dropped:", len(bad), collections.Counter(bad.values()), [S[k]["name"] for k in bad])
    for k, s in S.items():
        shp, H = shapes[k]; p = Point(xy(s["lng"], s["lat"]))
        if k in bad: shp, H = None, "point"
        if shp is None and s.get("acres") and s["acres"] > .15: shp, H = p.buffer(math.sqrt(s["acres"] * ACRE / math.pi), 12), "size"
        l = adv.get(k, []); s["n"] = len(l); gated = sum(bool(says.search(f"{h.get('title', '')} {h.get('text', '')}") or ticked.get(h["id"])) for h in l)
        if gated: s["gated"] = gated
        if shp is not None:
            if any(gates[g].distance(shp) < 40 for g in gt.query(shp.buffer(40))): s["gate"] = 1
            s["how"] = H; s["a"] = round(shp.area / ACRE, 1); s["ring"] = [back(*c) for c in shp.simplify(2.5).exterior.coords]
        else: s["how"] = "point"
        # closed: a gate on the map, adverts say gated, or all lanes hang on one entrance; flats are taken as closed only when something says so
        s["entry"] = "closed" if s.get("gate") or gated else "one" if H == "lanes" else "guard" if s.get("guard") else "open" if through(p) and s.get("type") not in ("flats", None) else "unknown"
        how[H] += 1; s["id"] = k; out.append(s)
    # ---- names with no exact point: only their area is known
    areas = json.loads((HERE.parent / "data/dehradun-areas.json").read_text(encoding="utf-8")); place = {key(a) for a in areas} | {MP.key(a) for a in areas}
    done = {MP.key(n) for s in out for n in [s["name"], *s.get("also", [])]} | {MP.key(r["name"]) for r in app["rows"]}; more = {}
    vague = re.compile(r"(?i)luxury|\bflats?\b|it park|\bnear\b|\broad\b|^(kishanpur|clement town|dehrakhas|manoj kumar)$")
    for h in fin["items"]:
        n = (h.get("society") or "").strip(); k = MP.key(n)
        if len(k) > 5 and k not in done and k not in place and not vague.search(n): more.setdefault(k, {"name": n[:1].upper() + n[1:], "src": [], "pts": [], "area": h.get("area"), "kinds": []}); m = more[k]; m["pts"] += [(h["lat"], h["lng"])] if h.get("lat") and not h.get("wide") else []; m["src"] = sorted({*m["src"], h["src"]}); m["kinds"].append(h["kind"]); m["gated"] = m.get("gated", 0) + (1 if says.search(f"{h.get('title', '')} {h.get('text', '')}") or ticked.get(h["id"]) else 0)
    for k, m in more.items():
        pts = sorted(m.pop("pts")); at = {"lat": pts[len(pts) // 2][0], "lng": pts[len(pts) // 2][1], "how": "village"} if pts else {"how": "none"}; kinds = collections.Counter(m.pop("kinds")); kd = kinds.most_common(1)[0][0]
        out.append({**m, **at, "n": sum(kinds.values()), "entry": "closed" if m.get("gated") else "unknown", "id": key(m["name"]), "type": {"flat": "flats", "floor": "flats", "plot": "plots"}.get(kd, "villas")}); done.add(k); how["advert"] += 1
    plans = {p["key"]: p for p in json.loads((HERE / "cache/gov/plans.json").read_text(encoding="utf-8"))}; same = {"trophyestates", "citytownship", "officers", "teacher", "rivervalley", "duttaenclave", "defenceenclave"}
    named = {}
    for e in load(HERE / "cache/osm/names.json") + load(RAW / "named.json"):
        t = e.get("tags", {}); n = t.get("name:en") or t.get("name") or ""; c = e.get("center") or e
        if t.get("place") in ("neighbourhood", "suburb", "locality", "quarter") and OK.search(n) and c.get("lat"): named[MP.key(n)] = (n.title() if n.isupper() else n, round(c["lat"], 5), round(c["lon"], 5))
    for k, q in plans.items():
        if k in done or k in same: continue
        o = named.pop(k, None); la, ln = o[1:] if o and math.dist(xy(o[2], o[1]), xy(q["lng"], q["lat"])) < 3000 else (q["lat"], q["lng"])
        out.append({"name": q["name"], "lat": la, "lng": ln, "src": ["gov"], "area": q["area"], "type": "plots", "n": 0, "how": "point" if o else "village", "entry": "unknown", "id": key(q["name"])}); done.add(k); how["plan lists"] += 1
    for k, (n, la, ln) in named.items():
        if k not in done and len(k) > 4 and 30.1 < la < 30.6: out.append({"name": n, "lat": la, "lng": ln, "src": ["osm"], "n": 0, "how": "point", "entry": "unknown", "id": key(n)}); done.add(k); how["map names"] += 1
    for s in out:
        for n in [s["name"], *s.get("also", [])]:
            if MP.key(n) in plans: s["plans"] = plans[MP.key(n)]["n"]
    ids = collections.Counter(s["id"] for s in out); print("ids used twice", [k for k, v in ids.items() if v > 1])
    out.sort(key=lambda s: (-s["n"], s["name"])); (WEB / "societies.json").write_text(json.dumps({"made": __import__("datetime").date.today().isoformat(), "rows": out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(len(out), how, collections.Counter(s["entry"] for s in out), collections.Counter(s.get("type") for s in out), "bytes", (WEB / "societies.json").stat().st_size)
    if "why" in sys.argv:
        q = Point(xy(78.0923051, 30.3842347)); e, _ = segs[tree.nearest(q)]; i = part[e[0]]
        while i is not None and i != root: w = web(i); print("chain", i, w and round(w[0].area / ACRE, 1), w and round(w[1])); i = up.get(i)
    pv = S.get("pleasantvalley"); print({a: b for a, b in pv.items() if a != "ring"}, len(pv.get("ring", [])))
    d = [(s["name"], s["a"], s["acres"]) for s in out if s["how"] in ("lanes", "drawn") and s.get("acres")]; print("against stated acres", d[:25])

if __name__ == "__main__": main()
