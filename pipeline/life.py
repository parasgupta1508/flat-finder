"""Everyday places for the finder: schools to government offices, plus railway lines and reported traffic jams.

  PYTHONUTF8=1 uv run python life.py     -> web/public/data/gov/life.json

Places: OpenStreetMap, which is incomplete. A place missing here may still exist. Jams: stretches the traffic police named to the press (data/dehradun-jams.json).
"""
import json, re, time, urllib.parse, urllib.request
from pathlib import Path

import upcoming as U

HERE = Path(__file__).parent
ASK = {
    "life_a": '(nwr[shop~"^(mall|supermarket|department_store)$"]({b});nwr[amenity~"^(cinema|marketplace|university|college|school|kindergarten|prep_school|training|language_school|library|hospital|clinic|pharmacy|bank|bus_station|police|fire_station|courthouse|townhall|post_office|crematorium|student_accommodation)$"]({b}););',
    "life_b": '(nwr[office~"^(government|educational_institution|research|it)$"]({b});nwr[leisure~"^(park|sports_centre|fitness_centre|stadium|swimming_pool)$"]({b});nwr[landuse=cemetery]({b});nwr[tourism=hostel]({b});nwr[building=dormitory]({b});node[highway=bus_stop]({b});nwr[amenity~"^(restaurant|cafe|fast_food)$"]({b}););',
}
RULES = [("mall", r"shop=(mall|department_store)"), ("market", r"shop=supermarket|amenity=marketplace"), ("cinema", r"amenity=cinema"), ("university", r"amenity=(university|college)"), ("school", r"amenity=(school|kindergarten)"),
         ("institute", r"amenity=(prep_school|training|language_school)|office=(educational_institution|research)"), ("hostel", r"tourism=hostel|building=dormitory|amenity=student_accommodation"), ("hospital", r"amenity=hospital"), ("clinic", r"amenity=(clinic|pharmacy)"),
         ("office", r"office=government|amenity=(courthouse|townhall|post_office)"), ("police", r"amenity=(police|fire_station)"), ("bank", r"amenity=bank"), ("bus", r"amenity=bus_station|highway=bus_stop"), ("park", r"leisure=(park|stadium)"),
         ("sport", r"leisure=(sports_centre|fitness_centre|swimming_pool)"), ("food", r"amenity=(restaurant|cafe|fast_food)"), ("library", r"amenity=library"), ("it", r"office=it"), ("cremation", r"amenity=crematorium|landuse=cemetery")]
# named by what it is, when the map's tag is too general
INSTITUTE = re.compile(r"\b(institute|academy|coaching|classes|polytechnic|\biti\b|training)\b", re.I)


def fetch(k):
    f = HERE / f"cache/osm/{k}.json"
    if not f.exists():
        r = urllib.request.Request("https://overpass-api.de/api/interpreter", data=urllib.parse.urlencode({"data": f"[out:json][timeout:50];{ASK[k].format(b=U.BOX)}out tags center;"}).encode(), headers={"User-Agent": "flat-finder-layers/1.0"})
        f.write_bytes(urllib.request.urlopen(r, timeout=58).read())
        time.sleep(1)
    return json.loads(f.read_text(encoding="utf-8"))["elements"]


def main():
    out, seen = {k: [] for k, _ in RULES}, set()
    for e in fetch("life_a") + fetch("life_b"):
        t, p = e["tags"], e if "lat" in e else e.get("center")
        tags = " ".join(f"{k}={v}" for k, v in t.items() if k in ("shop", "amenity", "office", "leisure", "tourism", "building", "highway", "landuse"))
        k = next((k for k, rx in RULES if re.search(rx, tags)), None)
        name = (t.get("name:en") or t.get("name") or "").strip()
        if not k or not p or (not name and k in ("school", "university", "hospital", "office", "institute", "mall", "cinema")):
            continue
        if k in ("school", "university") and INSTITUTE.search(name) and not re.search(r"medical|university|college|school", name, re.I):
            k = "institute"
        at = (round(p["lat"], 4), round(p["lon"], 4))
        if (k, name.lower(), round(at[0], 2), round(at[1], 2)) in seen and name:   # the same campus drawn as a point and as a shape
            continue
        seen.add((k, name.lower(), round(at[0], 2), round(at[1], 2)))
        out[k].append([*at, name])
    roads = U.graph([[(round(p["lon"], 5), round(p["lat"], 5)) for p in e["geometry"]] for e in U.osm("main_roads")])
    jams = json.load(open(HERE.parent / "data/dehradun-jams.json", encoding="utf-8"))
    for j in jams["jams"]:
        if j.get("to"):
            j["line"] = U.path(roads, tuple(j["at"][::-1]), tuple(j["to"][::-1]))
    rail = [[(round(p["lon"], 5), round(p["lat"], 5)) for p in e["geometry"]] for e in json.load(open(HERE / "cache/osm/rail.json", encoding="utf-8"))["elements"]]
    f = HERE.parent / "web/public/data/gov/life.json"
    f.write_text(json.dumps({"places": out, "jams": jams["jams"], "rail": rail}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print({k: len(v) for k, v in out.items()}, f.stat().st_size // 1024, "KB")
    for j in jams["jams"]:
        print(j["name"], round(sum(U.km(a, b) for a, b in zip(j.get("line", []), j.get("line", [])[1:])), 1), "km")


if __name__ == "__main__":
    main()
