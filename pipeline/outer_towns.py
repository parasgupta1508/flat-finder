"""Adds the towns next to the Dehradun map: Haridwar, Roorkee, Rishikesh, Narendra Nagar, Mussoorie.

  PYTHONUTF8=1 uv run --with numpy --with pyproj --with scipy python outer_towns.py     # after build_finder.py, approved.py and societies.py, before dealers.py

Reads the pages saved by outer_crawl.py, and rera_projects.json. Adds to dehradun-finder.json, gov/approved.json and societies.json; a second run first takes out what the last one added.
Our land plan, flood and height data stop at the Dehradun box, so nothing south of it gets land facts or a score.
Many colonies in Haridwar district share a name with one in Dehradun. Everything there carries dist = "Haridwar", and names are never joined across it.
A locality with no point in data/outer-places.json is shown as a circle over its whole town (`intown`).
"""
import collections, json, re, statistics
from pathlib import Path
import build_finder as BF, build_homes as B, prospects

HERE, WEB = Path(__file__).parent, BF.WEB
rd = lambda p: json.loads(Path(p).read_text(encoding="utf-8")); key = BF.key
BOOK = rd(HERE.parent / "data/outer-places.json"); AREAS = rd(HERE.parent / "data/dehradun-areas.json"); FAR = re.compile(r"(?i)\b(chamba|kanatal|kirtinagar|biharigarh|new tehri|tehri, tehri|dhanaulti)\b")
TOWNS = BOOK["towns"]; NAMES = {}
for p in BOOK["places"]:
    for n in [p["name"], *p["also"]]: NAMES[key(n), p["town"]] = p
LOCAL = {key(k): (k, v) for k, v in AREAS.items() if B.km(*v, *TOWNS["Rishikesh"][:2]) < 14}
district = lambda t: "Haridwar" if t in ("Haridwar", "Roorkee") else None


def nearest_town(lat, lng):
    if B.km(lat, lng, *TOWNS["Rishikesh"][:2]) < 8 and lat < 30.145: return "Rishikesh"   # Tapovan and Muni Ki Reti are in Narendra Nagar tehsil, but everyone calls them Rishikesh
    t = min(TOWNS, key=lambda t: B.km(lat, lng, *TOWNS[t][:2])); return t if B.km(lat, lng, *TOWNS[t][:2]) < 26 else None


def label(name, town):
    """The same name in Dehradun, or in two of these towns, needs its town beside it."""
    clash = any(key(a) == key(name) or key(a).startswith(key(name) + " rishikesh") and town != "Rishikesh" for a in AREAS) or any(k == key(name) and t != town for k, t in NAMES)
    return f"{name} ({town})" if clash else name


def find(raw, town):
    """(area name, town, [lat, lng] or None) for a locality as a portal writes it."""
    raw = re.sub(r"\s+", " ", raw or "").strip(" ,").replace("DelhI", "Delhi")
    if key(raw) in map(key, TOWNS): t = next(t for t in TOWNS if key(t) == key(raw)); return t, t, NAMES[key(t), t]["at"] if (key(t), t) in NAMES else None
    for part in [raw, *raw.split(",")]:
        k = key(part)
        for t in [town, *TOWNS]:
            if (k, t) in NAMES and (t == town or district(t) and district(t) == district(town) or t == "Narendra Nagar" and town == "Rishikesh"): p = NAMES[k, t]; return (p["name"] if p["name"] == t else label(p["name"], t)), t, p["at"]
        if town == "Rishikesh":
            k = key(BOOK["same_as"].get(k, part))
            if k in LOCAL: return LOCAL[k][0], town, LOCAL[k][1]
    raw = raw.split(",")[0].strip(); return label(raw.title() if raw.islower() else raw, town), town, None


def place(x, raw, town, own=None):
    area, town, at = find(raw, town); own = own if own and (not at or B.km(*own, *at) < 4) and B.km(*own, *TOWNS[town][:2]) < 26 else None
    at = at or own; x.update(area=area, city=town, dist=district(town), out=1, loc="named" if x.get("society") else "area")
    if at: x.update(lat=round(at[0], 3), lng=round(at[1], 3))
    else: la, ln, r = TOWNS[town]; x.update(lat=la, lng=ln, wide=r, loc="area", **({} if area == town else {"intown": town}))
    return x


def adverts():
    old = BF.pages; BF.pages = lambda s: old("outer_" + s); sy, rei = list(BF.squareyards()), list(BF.realestateindia()); BF.pages = old
    shared = collections.defaultdict(set)
    for x in sy:
        if x["at"]: shared[tuple(round(v, 3) for v in x["at"])].add(key(x["area"]))
    for x in sy:
        at = x.pop("at"); town = at and nearest_town(*at)
        if not town: continue
        yield place(x, x["area"], town, None if len(shared[tuple(round(v, 3) for v in at)]) > 2 else at)
    for x in rei:
        x.pop("at"); a = x["area"] or ""; last = a.split(", ")[-1]
        town = last if last in TOWNS else "Narendra Nagar" if a.startswith("Narendra") else None
        if town and not FAR.search(a): yield place(x, a.rsplit(", ", 1)[0] if ", " in a else a, town)
    for x in B.from_magicbricks(rd(HERE / "cache/listings_outer.json")):
        town = nearest_town(x["lat"], x["lng"])
        if town: yield place({k: v for k, v in x.items() if k not in ("at_society", "city", "lat", "lng")}, x["area"], town, (x["lat"], x["lng"]))


def registered():
    """RERA projects outside the box of approved.py: Haridwar district, Narendra Nagar and Yamkeshwar."""
    for r in rd(HERE / "cache/rera_projects.json"):
        ad = r["address"]
        if r["revoked"] or not re.search(r"(?i)haridwar, uttarakhand|roorkee|tehri|pauri|narendra ?nagar", ad): continue
        south = bool(re.search(r"(?i)haridwar, uttarakhand|roorkee", ad)); t = f" {key(r['project'] + ' , ' + ad)} "
        hit = [(t.index(f" {k} "), p) for (k, town), p in NAMES.items() if f" {k} " in t and bool(district(town)) == south and k not in ("narendra", "narendra nagar")]
        hit += [] if south else [(t.index(f" {k} "), {"name": n, "town": "Rishikesh", "at": v}) for k, (n, v) in LOCAL.items() if f" {k} " in t and k != "rishikesh"]
        weak = {"Jwalapur", "Bhagwanpur", "Laksar", "Manglaur"}; hit.sort(key=lambda h: (h[1]["name"] in weak, h[0]))   # these also name a tehsil or pargana
        town = hit[0][1]["town"] if hit else "Roorkee" if re.search(r"(?i)roorkee,\s*haridwar, uttarakhand", ad) else "Haridwar" if south else "Narendra Nagar"
        name = re.sub(r"\b(Ii|Iii|Iv|Llp|Amp)\b", lambda m: m[0].upper(), r["project"].title()) if r["project"].isupper() or r["project"].islower() else r["project"]
        sure = hit and not (hit[0][1]["name"] in weak and re.search(rf"(?i)(pargana|paragana|tehsil|parag?na)[ ,-]*{hit[0][1]['name']}", ad))
        x = {"id": r["reg"], "rera": r["reg"], "name": name.strip(), "type": r["what"] or r["type"], "date": f"20{r['reg'][7:9]}-{r['reg'][5:7]}", "acres": r.get("acres"), "city": town, "dist": district(town), "out": 1}
        if sure: x.update(area=label(hit[0][1]["name"], hit[0][1]["town"]) if hit[0][1]["town"] != "Rishikesh" else hit[0][1]["name"], lat=hit[0][1]["at"][0], lng=hit[0][1]["at"][1])
        else: x["area"] = town
        yield {k: v for k, v in x.items() if v is not None}


def main():
    F, A, S = rd(WEB / "dehradun-finder.json"), rd(WEB / "gov/approved.json"), rd(WEB / "societies.json"); last = F.get("outer", {"areas": [], "wide": []})
    base = [h for h in F["items"] if not h.get("out")]; ids = {h["id"] for h in base}; urls = {h["url"] for h in base} | {u for h in base for u in (h.get("also") or {}).values()}
    raw = {x["id"]: x for x in adverts()}; new = [x for x in raw.values() if x["id"] not in ids and x["url"] not in urls]
    for x in new: x.setdefault("rate", None)
    new = BF.merge(new)
    # the same advert on another site, already on the map
    sig = lambda x: (x["deal"], x["kind"], x.get("bhk"), x.get("price"), x.get("plot") or x.get("built"), key(x.get("area"))); known = {sig(h): h for h in base if h.get("price") and (h.get("plot") or h.get("built")) and h.get("area")}; keep = []
    for x in new:
        h = known.get(sig(x))
        if h and h["src"] != x["src"]: h["also"] = {**(h.get("also") or {}), x["src"]: x["url"]}
        else: keep.append(x)
    for x in keep:
        size = x.get("plot")
        if x["src"] in ("sy", "rei") and x.get("price"):
            rate = round(x["price"] / (size / 9)) if size and x["kind"] in ("plot", "farm", "commercial") else None; odd = bool(rate and not 1500 <= rate <= 600000) or x["price"] < 300000
            x["rate"], x["odd"] = None if odd else rate, odd or None
        x["km"] = round(B.km(x["lat"], x["lng"], *BF.CENTRE))
    land = B.Land(HERE / "cache/gov/facts.npz"); setting, near, facts = BF.Setting(land), prospects.Near(land), {}
    for x in keep:
        if x.get("wide"): continue
        k = f"{x['lat']},{x['lng']},700"
        if k not in F["places"] and k not in facts:
            facts[k] = setting.at(x["lat"], x["lng"], 700)
            if facts[k]: facts[k].update(near.at(x["lat"], x["lng"], 700))
        if F["places"].get(k) or facts.get(k): x["g"] = k
    F["places"].update({k: v for k, v in facts.items() if v})
    items = base + [{k: v for k, v in x.items() if v not in (None, "", [])} for x in keep]
    rates = collections.defaultdict(list); offers = [x for x in items if x["kind"] == "plot" and x.get("rate") and x.get("area") and not x.get("clash")]
    mine = {x["area"].split(", ")[0] for x in keep}
    same = collections.Counter((x["src"], x["area"], round(x["rate"], -2)) for x in offers)
    for x in offers:
        n = same[x["src"], x["area"], round(x["rate"], -2)]
        if x.get("out") and n >= 8: x["bulk"] = n
    for x in prospects.one_voice(offers):
        if x["area"].split(", ")[0] in mine: rates[x["area"].split(", ")[0]].append(x["rate"])
    F["plot_rates"] = {k: v for k, v in F["plot_rates"].items() if k not in last["areas"]}
    fresh = {a: [len(r), round(statistics.median(r))] for a, r in rates.items() if len(r) >= 3 and (a not in F["plot_rates"] or len(r) > F["plot_rates"][a][0])}; F["plot_rates"].update(fresh)
    wide = sorted({x["area"] for x in keep if x.get("wide")} - set(F["wide"]) | set(last["wide"]) & {x["area"] for x in keep if x.get("wide")})
    F["wide"] = [w for w in F["wide"] if w not in last["wide"]] + wide; F["outer"] = {"areas": [a for a in fresh if not any(h.get("area", "").split(", ")[0] == a for h in base)], "wide": wide}; F["items"] = items
    blob = json.dumps(F, ensure_ascii=False, separators=(",", ":"))
    leak = [x["id"] for x in keep for f in ("title", "text", "area", "society", "dealer") if re.search(r"(?<!\d)(?:\+?91[- ]?)?[6-9]\d{4}[- ]?\d{5}(?!\d)", str(x.get(f) or ""))]
    if leak: raise SystemExit(f"phone-like numbers left in the text: {leak[:5]}")

    have = {r["id"] for r in A["rows"] if not r.get("out")}; rows = [r for r in registered() if r["id"] not in have]; outer_ids = {x["id"] for x in keep}
    A["match"] = {k: v for k, v in A["match"].items() if k not in {h["id"] for h in F["items"] if h.get("out")} | outer_ids}; A["rows"] = [r for r in A["rows"] if not r.get("out")]; hits = 0
    bare = lambda n: re.sub(r"\b(phase|ph|part|extension|extn|extention)\b.*", "", key(n)).strip(); by = collections.defaultdict(list)
    for r in rows:
        if len(bare(r["name"])) > 6: by[r.get("dist"), bare(r["name"])].append(r)
    for x in keep:
        t = f" {key(' '.join(str(x.get(f) or '') for f in ('society', 'text', 'title')))} "
        for (d, n), rs in by.items():
            if d == x.get("dist") and " " in n and f" {n} " in t: A["match"][x["id"]] = [r["id"] for r in rs][:3]; hits += 1; break
    for r in rows: r["n"] = sum(r["id"] in v for k, v in A["match"].items() if k in outer_ids)
    A["rows"] += rows
    named = {(r.get("dist"), re.sub(r"[^a-z0-9]", "", bare(r["name"]))) for r in rows}; soc = collections.defaultdict(list)
    known_soc = {re.sub(r"[^a-z0-9]", "", key(n)) for s in S["rows"] if not s.get("out") for n in [s["name"], *s.get("also", [])]}
    for x in keep:
        k = re.sub(r"[^a-z0-9]", "", key(x.get("society")))
        if len(k) > 5 and (x.get("dist"), re.sub(r"[^a-z0-9]", "", bare(x["society"]))) not in named and not (not x.get("dist") and k in known_soc) and not re.search(r"(?i)\bflats?\b|\bnear\b|\broad\b|luxury", x["society"]): soc[x.get("dist"), k].append(x)
    S["rows"] = [s for s in S["rows"] if not s.get("out")]
    for (d, k), g in soc.items():
        p = next((x for x in g if not x.get("wide")), None); kd = collections.Counter(x["kind"] for x in g).most_common(1)[0][0]
        S["rows"].append({"name": g[0]["society"], "src": sorted({x["src"] for x in g}), "area": g[0]["area"], **({"lat": p["lat"], "lng": p["lng"], "how": "village"} if p else {"how": "none"}), "n": len(g), "entry": "unknown", "id": f"{(d or 'out').lower()}-{k}", "type": {"flat": "flats", "floor": "flats", "plot": "plots"}.get(kd, "villas"), "out": 1, **({"dist": d} if d else {})})
    (WEB / "dehradun-finder.json").write_text(blob, encoding="utf-8")
    for f, d in (("gov/approved.json", A), ("societies.json", S)): (WEB / f).write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    c = collections.Counter
    print(len(raw), "read,", len(keep), "added,", len(items), "in all |", c(x["city"] for x in keep), c(x["src"] for x in keep), c(x["kind"] for x in keep)); print("whole town only", sum(bool(x.get("wide")) for x in keep), "| with land facts", sum("g" in x for x in keep), "| KB", len(blob) // 1024)
    print("no point:", c(f"{x['area']}, {x['city']}" for x in keep if x.get("intown")).most_common(40)); print("RERA projects added", len(rows), c(r["city"] for r in rows), "with a place", sum("lat" in r for r in rows), "| adverts matched", hits, "| societies from adverts", len(soc))
    print("RERA with no place", [r["name"] for r in rows if "lat" not in r][:60]); print("rates", dict(list(fresh.items())[:40]))


if __name__ == "__main__": main()
