"""Lines for the upcoming roads, rail and ropeway: web/public/data/gov/upcoming.geojson.

  PYTHONUTF8=1 uv run python upcoming.py

Most lines come from the route files of the state public works plan 2026-31 (pwduk.in/masterplan). The rest are traced, and each line says how (`how`). Facts and sources stay in data/dehradun-projects.json.
Reads OpenStreetMap ways kept in cache/osm (fetched when missing). The ropeway, the ring road and the Saharanpur railway have no line, because no route is public.
"""
import heapq, json, math, re, urllib.parse, urllib.request
from pathlib import Path

HERE = Path(__file__).parent
GOV = HERE.parent / "web/public/data/gov"
BOX = "30.054,77.729,30.594,78.355"
ASK = {"main_roads": f'way[highway~"^(motorway|trunk|primary|secondary)$"]({BOX});', "building_now": f'(way[highway~"^(construction|proposed)$"]({BOX});way[railway~"^(construction|proposed)$"]({BOX}););',
       "names": f'(nwr[landuse=residential][name]({BOX});nwr[place][name]({BOX});nwr[building][name]({BOX}););', "city_water": 'way[waterway](30.25,78.00,30.42,78.12);', "power": f'(way[power=line]({BOX});nwr[power~"^(substation|plant)$"]({BOX}););'}
km = lambda a, b: math.hypot((a[1] - b[1]) * 110.9, (a[0] - b[0]) * 111.3 * math.cos(math.radians(a[1])))


def osm(name):
    f = HERE / f"cache/osm/{name}.json"
    if not f.exists():
        q = f"[out:json][timeout:60];{ASK[name]}out tags {'center' if name == 'names' else 'geom'};"
        r = urllib.request.Request("https://overpass-api.de/api/interpreter", data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": "flat-finder-layers/1.0"})
        f.write_bytes(urllib.request.urlopen(r, timeout=70).read())
    return json.loads(f.read_text(encoding="utf-8"))["elements"]


def graph(lines, join=0.0):
    """Points joined along the lines; `join` km also bridges small gaps between line ends."""
    G, ends = {}, []
    for ln in lines:
        for a, b in zip(ln, ln[1:]):
            G.setdefault(a, []).append((b, km(a, b))), G.setdefault(b, []).append((a, km(a, b)))
        ends += [ln[0], ln[-1]]
    for i, a in enumerate(ends):
        for b in ends[i + 1:]:
            if a != b and km(a, b) <= join:
                G[a].append((b, km(a, b) * 3)), G[b].append((a, km(a, b) * 3))
    return G


def path(G, a, b):
    """Shortest way between the points of the graph nearest to a and b."""
    s, t = (min(G, key=lambda p: km(p, q)) for q in (a, b))
    best, back, heap = {s: 0}, {}, [(0, s)]
    while heap:
        d, p = heapq.heappop(heap)
        if p == t:
            break
        if d > best[p]:
            continue
        for q, w in G[p]:
            if d + w < best.get(q, 1e9):
                best[q], back[q] = d + w, p
                heapq.heappush(heap, (d + w, q))
    out = [t]
    while out[-1] != s:
        out.append(back[out[-1]])
    return out[::-1]


PWD = "https://pwduk.in/masterplan/assets/maps/project_%d_01.kml"


def kml(n):
    """Every line drawn in the route file of a project in the state public works plan: (length, points), longest first."""
    f = HERE / f"cache/gov/pwd/project_{n}_01.kml"
    if not f.exists():
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_bytes(urllib.request.urlopen(urllib.request.Request(PWD % n, headers={"User-Agent": "flat-finder-layers/1.0"}), timeout=60).read())
    out = []
    for c in re.findall(r"<LineString>.*?<coordinates>(.*?)</coordinates>", f.read_text(encoding="utf-8", errors="replace"), re.S):
        c = [tuple(float(v) for v in x.split(",")[:2]) for x in c.split()]
        out.append((sum(km(a, b) for a, b in zip(c, c[1:])), c))
    return sorted(out, key=lambda x: -x[0])


def thin(ln, tol=.012):
    """Drop points closer than `tol` km to the straight line between their neighbours (Douglas-Peucker)."""
    keep, todo = {0, len(ln) - 1}, [(0, len(ln) - 1)]
    while todo:
        a, b = todo.pop()
        (x1, y1), (x2, y2) = ln[a], ln[b]
        kx, ky = 111.3 * math.cos(math.radians(y1)), 110.9
        dx, dy = (x2 - x1) * kx, (y2 - y1) * ky
        best, at = 0, None
        for i in range(a + 1, b):
            px, py = (ln[i][0] - x1) * kx, (ln[i][1] - y1) * ky
            t = max(0, min(1, (px * dx + py * dy) / ((dx * dx + dy * dy) or 1)))
            d = math.hypot(px - t * dx, py - t * dy)
            if d > best:
                best, at = d, i
        if best > tol:
            keep.add(at)
            todo += [(a, at), (at, b)]
    return [(round(ln[i][0], 5), round(ln[i][1], 5)) for i in sorted(keep)]


def chain(parts):
    """Join lines end to end, turning each one round when needed."""
    out = list(parts[0])
    for p in parts[1:]:
        if min(km(out[0], p[0]), km(out[0], p[-1])) < min(km(out[-1], p[0]), km(out[-1], p[-1])):
            out.reverse()
        out += p if km(out[-1], p[0]) <= km(out[-1], p[-1]) else p[::-1]
    return out


# widening of a street already there, or not a road at all: drawn, but it does not make a place "near a new road"
MINOR = {"kargi", "sh80", "araghar", "kuthal", "sabhawala", "jogiwala", "ebrt", "rail"}


def main():
    pt = lambda p: (round(p["lon"], 5), round(p["lat"], 5))
    roads = graph([[pt(p) for p in e["geometry"]] for e in osm("main_roads")])
    water = graph([[pt(p) for p in e["geometry"]] for e in osm("city_water")], .3)
    longest = lambda n: [kml(n)[0][1]]
    tunnel = kml(65)
    official = "The route file in the state public works plan. The final edge can still move."
    ways = {   # id: (lines, how it was drawn)
        "jhajra": (longest(61), official), "bhaniyawala": (longest(63), official), "paonta": (longest(62), official), "rishikesh": (longest(43), official),
        "song4": (longest(48), official), "kalsi": ([x[1] for x in kml(75)[:1]], official), "kuthal": (longest(50), official), "jogiwala": (longest(76), official), "shyampur": (longest(72), official),
        "suwakholi": (longest(17), official), "sh80": (longest(18), official), "kargi": ([next(c for n, c in kml(13) if abs(n - 2.62) < .06)], official),
        "sabhawala": ([next(c for n, c in kml(14) if abs(n - 3.17) < .1)], official),
        "mussoorie2": ([chain([next(c for n, c in tunnel if abs(n - w) < .05) for w in (9.90, 7.12, 14.22, 8.73)])], "Option 3 in the state public works plan. The highway authority says the route is not final."),
        "araghar": ([path(roads, (78.0545, 30.2955), (78.0494, 30.3118))], "Drawn along today’s road between the two published ends."),
        "mohkampur": ([path(roads, (78.0795, 30.2716), (77.970, 30.252))], "Drawn along NH-7 past Ajabpur and ISBT, as the state plan shows it. The final line is not approved."),
        "rispana": ([path(water, (78.0598, 30.2969), (78.0855, 30.3790))], "Drawn along the Rispana river, as described. Ramps and width are not known."),
        "bindal": ([path(water, (78.0205, 30.2850), (78.0680, 30.3760))], "Drawn along the Bindal river, as described. Ramps and width are not known."),
        "ebrt": ([c for n, c in kml(47) if any(abs(n - w) < .01 for w in (6.97, 5.05, 2.15))], "The older Metro Neo route, from a file in the state plan. The electric bus route may differ."),
    }
    info = {p["id"]: p for p in json.load(open(HERE.parent / "data/dehradun-projects.json", encoding="utf-8"))["projects"]}
    out = []
    for i, (lines, how) in ways.items():
        p = info[i]
        for ln in lines:
            ln, long = thin(ln), sum(km(a, b) for a, b in zip(ln, ln[1:]))
            out.append({"type": "Feature", "properties": {"id": i, "name": p["name"], "status": p["status"], "kind": p["kind"], "minor": i in MINOR, "how": how, "km": round(long, 1)}, "geometry": {"type": "LineString", "coordinates": ln}})
            print(i, p["status"], round(long, 1), "km", len(ln), "points", ln[0], ln[-1])
    for e in osm("building_now"):
        if e["tags"].get("construction") == "rail":
            out.append({"type": "Feature", "properties": {"id": "rail", "name": "Rishikesh–Karnaprayag railway", "status": "building", "kind": "transit", "minor": True, "how": "OpenStreetMap, marked there as a rough line. Partly in tunnel."}, "geometry": {"type": "LineString", "coordinates": [pt(p) for p in e["geometry"]]}})
    (GOV / "upcoming.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
