"""Distance by road from every property and society to the places people ask about.

  PYTHONUTF8=1 uv run python landmarks.py     -> web/public/data/gov/reach.json

Points: OpenStreetMap. It does not mark Kirsali Chowk, so that one is the Kirsali point on Sahastradhara Road (marked * on the page).
Roads: the public OSRM server on OpenStreetMap data. Few and slow requests, answers are kept in cache/reach.json. Traffic is not in it, so only km are shown.
"""
import json, time, urllib.request
from pathlib import Path

HERE = Path(__file__).parent
DATA = HERE.parent / "web/public/data"
# key: name, lat, lng, how sure
PLACES = {
    "clock": ("Clock Tower", 30.3243, 78.0419), "zoo": ("Dehradun Zoo", 30.3901, 78.0748), "kirsali": ("Kirsali Chowk*", 30.3732, 78.1061),
    "airport": ("Airport", 30.1954, 78.1928), "isbt": ("ISBT", 30.2878, 77.998), "rail": ("Railway station", 30.3143, 78.0336),
    "it": ("IT Park", 30.3618, 78.0874), "fri": ("FRI", 30.3419, 78.0015), "mussoorie": ("Mussoorie Library", 30.46, 78.0665),
    "rishikesh": ("Rishikesh ghat", 30.1037, 78.302), "aiims": ("AIIMS Rishikesh", 30.0809, 78.2865), "haridwar": ("Haridwar station", 29.9475, 78.1543), "roorkee": ("Roorkee station", 29.8521, 77.8749),
}
STEP = 85   # the server takes 100 points at a time


def main():
    pts = set()
    for h in json.load(open(DATA / "dehradun-finder.json", encoding="utf-8"))["items"] + json.load(open(DATA / "societies.json", encoding="utf-8"))["rows"]:
        if h.get("lat") and not h.get("wide"):
            pts.add(f"{h['lat']},{h['lng']}")
    f = HERE / "cache/reach.json"
    old = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    sig = json.dumps([v[1:] for v in PLACES.values()])
    got = old.get("at", {}) if old.get("sig") == sig else {}
    todo = sorted(pts - set(got))
    ends = [f"{b},{a}" for _, a, b in PLACES.values()]
    for i in range(0, len(todo), STEP):
        part = todo[i:i + STEP]
        n = len(part)
        at = ";".join([",".join(p.split(",")[::-1]) for p in part] + ends)
        u = f"https://router.project-osrm.org/table/v1/driving/{at}?sources={';'.join(map(str, range(n)))}&destinations={';'.join(str(n + k) for k in range(len(ends)))}&annotations=distance"
        r = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "flat-finder-layers/1.0"}), timeout=60))
        for p, row, s in zip(part, r["distances"], r["sources"]):
            # a point far from any mapped road has no honest road distance
            got[p] = None if s["distance"] > 1500 else [None if d is None else round((d + s["distance"]) / 1000, 1) for d in row]
        f.write_text(json.dumps({"sig": sig, "at": got}), encoding="utf-8")
        time.sleep(1.5)
    out = {"places": [[k, *v] for k, v in PLACES.items()], "at": {p: got[p] for p in sorted(pts) if got.get(p)}}
    (DATA / "gov/reach.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(len(todo), "asked,", len(out["at"]), "of", len(pts), "points")
    for p in list(out["at"])[::150]:
        print(p, dict(zip(PLACES, out["at"][p])))


if __name__ == "__main__":
    main()
