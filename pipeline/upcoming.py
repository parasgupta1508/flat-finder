"""Lines for the upcoming roads, rail and ropeway: web/public/data/gov/upcoming.geojson.

  PYTHONUTF8=1 uv run python upcoming.py

No official route map is public for most of them, so each line says how it was drawn (`how`). Facts and sources stay in data/dehradun-projects.json.
Reads OpenStreetMap ways kept in cache/osm (fetched when missing). The ropeway, ring road and Rishikesh bypass have no line, because their route or ends are not public.
"""
import heapq, json, math, urllib.parse, urllib.request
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


def main():
    pt = lambda p: (round(p["lon"], 5), round(p["lat"], 5))
    roads = graph([[pt(p) for p in e["geometry"]] for e in osm("main_roads")])
    water = graph([[pt(p) for p in e["geometry"]] for e in osm("city_water")], .3)
    ways = {   # id: (line, how it was drawn)
        "jhajra": ([(77.9189, 30.3461), (77.970, 30.252)], "Straight line between the two published ends. The road is 12 km and the ends are 11.5 km apart, so it stays close, but no route map is public."),
        "mohkampur": (path(roads, (78.0795, 30.2716), (77.970, 30.252)), "Drawn along NH-7 and the Delhi road, which the named localities follow. The final line is not approved."),
        "rispana": (path(water, (78.0598, 30.2969), (78.0855, 30.3790)), "Drawn along the Rispana river, as described. Ramps and width are not known."),
        "bindal": (path(water, (78.0205, 30.2850), (78.0680, 30.3760)), "Drawn along the Bindal river, as described. Ramps and width are not known."),
        "bhaniyawala": (path(roads, (78.160, 30.178), (78.285, 30.110)), "Drawn along today’s road, which is to be widened."),
        "paonta": (path(roads, (78.012, 30.334), (77.735, 30.440)), "Drawn along NH-7 in OpenStreetMap."),
    }
    info = {p["id"]: p for p in json.load(open(HERE.parent / "data/dehradun-projects.json", encoding="utf-8"))["projects"]}
    out = []
    for i, (ln, how) in ways.items():
        p, long = info[i], sum(km(a, b) for a, b in zip(ln, ln[1:]))
        out.append({"type": "Feature", "properties": {"id": i, "name": p["name"], "status": p["status"], "how": how, "km": round(long, 1)}, "geometry": {"type": "LineString", "coordinates": ln}})
        print(i, p["status"], round(long, 1), "km", len(ln), "points")
    for e in osm("building_now"):
        if e["tags"].get("construction") == "rail":
            out.append({"type": "Feature", "properties": {"id": "rail", "name": "Rishikesh–Karnaprayag railway", "status": "building", "how": "OpenStreetMap, marked there as a rough line. Partly in tunnel."}, "geometry": {"type": "LineString", "coordinates": [pt(p) for p in e["geometry"]]}})
    (GOV / "upcoming.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
