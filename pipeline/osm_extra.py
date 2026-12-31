"""More map layers for the finder: power lines, dumps and quarries, industry, hospitals, schools, stations, viewpoints (OpenStreetMap).

  PYTHONUTF8=1 python osm_extra.py     -> web/public/data/gov/extra.geojson
"""
import json, urllib.parse, urllib.request
from pathlib import Path

import upcoming

HERE = Path(__file__).parent
BOX = "30.03,77.68,30.6,78.4"
KINDS = {
    "power": 'way["power"="line"]({b});',
    "waste": 'nwr["landuse"~"^(landfill|quarry)$"]({b});nwr["amenity"="waste_transfer_station"]({b});',
    "industry": 'way["landuse"="industrial"]({b});',
    "hospital": 'nwr["amenity"="hospital"]["name"]({b});',
    "school": 'nwr["amenity"~"^(school|college|university)$"]["name"]({b});',
    "station": 'nwr["railway"="station"]["name"]({b});nwr["aeroway"="aerodrome"]["name"]({b});',
    "viewpoint": 'nwr["tourism"="viewpoint"]({b});nwr["waterway"="waterfall"]({b});nwr["natural"="waterfall"]({b});',
}


def kind_of(t):
    if t.get("power") == "line": return "power"
    if t.get("power") == "substation": return "substation"
    if t.get("landuse") in ("landfill", "quarry") or t.get("amenity") == "waste_transfer_station": return "waste"
    if t.get("landuse") == "industrial": return "industry"
    if t.get("amenity") == "hospital": return "hospital"
    if t.get("amenity") in ("school", "college", "university"): return "school"
    if t.get("railway") == "station" or t.get("aeroway"): return "station"
    return "viewpoint"


def main():
    f = HERE / "cache/osm/extra.json"
    if not f.exists():
        q = "[out:json][timeout:45];(" + "".join(v.format(b=BOX) for v in KINDS.values()) + ");out tags center geom;"
        r = urllib.request.Request("https://overpass-api.de/api/interpreter", data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": "flat-finder-layers/1.0"})
        f.write_bytes(urllib.request.urlopen(r, timeout=50).read())
    out, n = [], {}
    subs = [e for e in upcoming.osm("power") if e["tags"].get("power") == "substation"]
    for e in json.loads(f.read_text(encoding="utf-8"))["elements"] + subs:
        t = e.get("tags", {})
        k = kind_of(t)
        ring = [[round(p["lon"], 5), round(p["lat"], 5)] for p in e.get("geometry") or []]
        if k == "power" and len(ring) > 1:
            g = {"type": "LineString", "coordinates": ring}
        elif k in ("waste", "industry") and len(ring) > 3 and ring[0] == ring[-1]:
            g = {"type": "Polygon", "coordinates": [ring]}
        else:
            b = e.get("bounds")
            at = [e["lon"], e["lat"]] if "lon" in e else [(b["minlon"] + b["maxlon"]) / 2, (b["minlat"] + b["maxlat"]) / 2] if b else None
            if not at or k in ("power", "industry"):
                continue
            g = {"type": "Point", "coordinates": [round(v, 5) for v in at]}
        p = {"kind": k, "name": t.get("name:en") or t.get("name") or ""}
        if k == "power" and t.get("voltage"): p["name"] = f"{int(t['voltage'].split(';')[0]) // 1000} kV line" if t["voltage"].split(";")[0].isdigit() else ""
        if k == "substation": p["name"] = p["name"] or (f"{t['voltage'].split(';')[0][:-3]} kV substation" if t.get("voltage") else "Substation")
        if k == "waste": p["name"] = p["name"] or {"quarry": "Quarry", "landfill": "Landfill"}.get(t.get("landuse"), "Waste station")
        out.append({"type": "Feature", "properties": p, "geometry": g})
        n[k] = n.get(k, 0) + 1
    o = HERE.parent / "web/public/data/gov/extra.geojson"
    o.write_text(json.dumps({"type": "FeatureCollection", "features": out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(n, o.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
