"""Houses, plots and flats for sale or rent, from Magicbricks listings and dealers' YouTube videos, with land facts.

usage: PYTHONUTF8=1 uv run --with numpy --with pyproj python build_homes.py dehradun [youtube properties.json] [folder with extract.py]
Reads cache/listings_<city>.json, the YouTube file and cache/gov/facts.npz. Writes web/public/data/<city>-homes.json.
Private by design: no phone number, no owner or agent name, and points rounded to about 100 m.
The portal puts nearly every listing on the centre of its area (2 of 3,234 had their own spot). When a listing or a
video title names a society we know, the pin goes to that society instead. Land facts describe the 700 m around the pin
and never one plot.
"""
import collections
import datetime
import difflib
import json
import math
import pathlib
import re
import statistics
import sys

ROOT = pathlib.Path(__file__).parent
WEB = ROOT.parent / "web" / "public" / "data"
KINDS = {"Residential House": "house", "Villa": "house", "Residential Plot": "plot", "Multistorey Apartment": "flat", "Studio Apartment": "flat", "Penthouse": "flat",
         "Builder Floor Apartment": "floor", "Commercial Land": "commercial", "Agricultural Land": "farm", "Farm House": "farm"}
YT_KINDS = {"Plot": "plot", "House / villa": "house", "Flat": "flat", "Agriculture / farm land": "farm", "Commercial": "commercial"}
SQFT = {"sq-ft": 1, "sqft": 1, "sq ft": 1, "sq-yrd": 9, "gaj": 9, "sq-m": 10.7639, "acre": 43560}  # bigha differs from place to place, so it is never converted

FAR = 8  # km. A society further than this from the area named beside it is a namesake, or one of the two is wrong
NEAR = 3  # km. Past this, the society's own locality must also match the area named (long roads have a far-off centre)
NAMESAKES = {"balaji enclave", "siddharth enclave", "evergreen city"}  # off Shimla Bypass and at Jhajra; off GMS Road and at Nathanpur; Dhaulas, or "south west" in a video


def fits(soc, lat, lng, area):
    """Whether a society is really the one meant, given the area named beside it."""
    d = km(lat, lng, soc["lat"], soc["lng"])
    shared = set(words(area).split()) & set(words(soc["locality"] or "").split()) - {"road", "dehradun", "vihar", "enclave", "colony", "nagar"}
    return d <= NEAR or d <= FAR and bool(shared)


def sqft(v, unit):
    try:
        return round(float(str(v).replace(",", "")) * SQFT[(unit or "").lower()])
    except (KeyError, ValueError, TypeError):
        return None


def clean_title(t):
    """Remove phone numbers, hashtags and shouting from a video title."""
    t = re.sub(r"\+?\d(?:[\s-]?\d){9,}|\b\d{7,}\b", " ", t)
    t = re.sub(r"\S+@\S+|#\S+|https?://\S+", " ", t)
    t = re.sub(r"\b(?:call|contact|whats ?app|mob(?:ile)?|ph(?:one)?)\b\s*(?:no\.?|number|us|now|me)?\s*[:\-–.]*\s*(?=[|,]|$)", " ", t, flags=re.I)
    t = re.sub(r"[\U0001F000-\U0001FFFF\u2600-\u27BF\uFE0F\u200d*]+", " ", t)
    t = re.sub(r"\s*([|,/])\s*(?:[|,/]\s*)+", r" \1 ", t)
    return re.sub(r"\s+", " ", t).strip(" |,-–:./")


def km(a, b, c, d):
    x, y = math.radians(d - b) * math.cos(math.radians((a + c) / 2)), math.radians(c - a)
    return 6371 * math.hypot(x, y)


HOME41, HOME31 = (1, 2, 3, 11), (1, 2)  # plan zones where homes are normally allowed


class Land:
    """Height, slope, river and plan facts around a point."""

    def __init__(self, path):
        import numpy as np
        from pyproj import Transformer
        self.f = {k: v for k, v in np.load(path).items()}
        self.to = Transformer.from_crs(4326, 32643, always_xy=True)

    def around(self, lat, lng, r=700):
        """Shares of the land within r metres: low ground by a river, forest or restricted land, homes allowed in the plan."""
        import numpy as np
        f = self.f
        x, y = self.to.transform(lng, lat)
        c, w, n = int((x - f["x0"]) / f["cell"]), int((f["y1"] - y) / f["cell"]), int(r / f["cell"])
        h, wid = f["z"].shape
        if not (n <= w < h - n and n <= c < wid - n):
            return None
        yy, xx = np.mgrid[-n:n + 1, -n:n + 1]
        disc = yy ** 2 + xx ** 2 <= n ** 2
        cut = lambda k: f[k][w - n:w + n + 1, c - n:c + n + 1][disc]
        z41, z31 = cut("z41"), np.where(cut("src31") == 3, 0, cut("z31"))  # a roughly placed sheet is not used
        z31 = np.where(z31 >= 11, 0, z31)
        known = (z41 > 0) | (z31 > 0)
        home = np.where(z41 > 0, np.isin(z41, HOME41), np.isin(z31, HOME31))
        pc = lambda m: int(round(100 * float(m.mean())))
        out = {"elev": int(round(float(np.nanmedian(cut("z"))))), "steep": pc(cut("slope") >= 15), "low": pc(cut("flood") >= 2), "green": pc(cut("wood") | cut("protected") | cut("reserved"))}
        if known.mean() >= .3:
            out["home"] = pc(home[known])
            out["plan"] = 2041 if (z41 > 0).sum() >= (z31 > 0).sum() else 2031
        return out


def from_magicbricks(L, by_id={}):
    for x in L:
        kind = KINDS.get(x["type"])
        if not kind or not x["lat"]:
            continue
        plot, cov = sqft(x["plot"], x["plot_unit"]), sqft(x["covered"], x["covered_unit"]) or (int(float(x["sqft"])) if x["sqft"] else None)
        if kind in ("plot", "farm", "commercial") and not plot:
            plot, cov = cov, None
        size = plot if kind in ("plot", "farm", "commercial") else plot or None
        price = int(x["price"]) if x["price"] else None
        soc = by_id.get(x.get("society_id"))
        if soc and not fits(soc, x["lat"], x["lng"], x["locality"] or ""):
            soc = None
        rate = round(price / (size / 9)) if price and size and x["deal"] == "Sale" and kind in ("plot", "farm", "commercial") else None
        flag = bool(rate and not 1500 <= rate <= 600000) or bool(price and x["deal"] == "Sale" and price < 300000)
        road = float(x["road_m"]) if x["road_m"] and re.fullmatch(r"[\d.]+", x["road_m"]) else None
        yield {"id": "m" + x["id"], "src": "mb", "kind": kind, "deal": "buy" if x["deal"] == "Sale" else "rent", "bhk": int(x["bhk"]) if str(x["bhk"] or "").isdigit() else None, "price": price, "rate": None if flag else rate, "odd": flag or None,
               "plot": plot, "built": cov, "raw": f"{x['plot']} {x['plot_unit']}" if x["plot"] and not plot else None, "road": road if road and road <= 15 else None, "road_listed": road if road and road > 15 else None, "facing": re.sub(r"\s*-\s*", "-", x["facing"]) if x["facing"] else None, "own": x["own"], "furnished": x["furnished"], "status": x["status"],
               "area": x["locality"], "city": x["city"], "society": x.get("society") or None, "at_society": 1 if soc else None, "lat": round(soc["lat"], 4) if soc else round(x["lat"], 3), "lng": round(soc["lng"], 4) if soc else round(x["lng"], 3),
               "date": x["posted"], "by": {"Owner": "owner", "Agent": "agent", "Builder": "builder"}.get(x["seller_type"]), "url": x["url"]}


def words(t):
    return " ".join(re.sub(r"[^a-z0-9]+", " ", t.lower()).split())


def society_book(societies, areas):
    """Societies with a real point, by id and by name. A name shared by two places, or that is also an area's name, is no use."""
    taken = {words(a) for a in areas}
    ok = [s for s in societies if not s["loc_approx"] and s["lat"]]
    centres = [s for s in ok if words(s["name"]) in taken]  # an area entered as a society: its point, and any society given the same one, is the area's
    ok = [s for s in ok if words(s["name"]) not in NAMESAKES and all(km(s["lat"], s["lng"], a["lat"], a["lng"]) > 0.05 for a in centres)]
    by_name = collections.defaultdict(list)
    for s in ok:
        by_name[words(s["name"])].append(s)
    names = {k: v[0] for k, v in by_name.items() if " " in k and k not in taken and all(km(v[0]["lat"], v[0]["lng"], s["lat"], s["lng"]) < 0.5 for s in v)}
    return {s["id"][1:]: s for s in ok}, names


def society_in(title, names, at=None, area=""):
    """The society a video's title names. Not one it is only "near", and not a namesake far from the area it names."""
    t = f" {words(title)} "
    hits = [k for k in names if f" {k} " in t and not re.search(rf" (near|opposite|opp|behind|beside|close to) (the )?{k} ", t)]
    s = names[max(hits, key=len)] if hits else None
    return s if s and (not at or fits(s, at[0], at[1], area)) else None


def right_places(places):
    """The portal knows one place for each name. Dealers' videos use two of those names for somewhere else."""
    # the Kandoli in videos is the village near UPES, not the one inside the city; which Kalyanpur is meant is not clear
    return {**{k: v for k, v in places.items() if k != "Kalyanpur"}, "Kandoli": places["Kandhauli"]}


def from_youtube(P, places, names={}):
    for p in P:
        kind = YT_KINDS[p["kind"]]
        s = sqft(p["size"], p["unit"])
        at = next((places[a] for a in p["areas"] if a in places), None)
        soc = society_in(p["title"], names, at, " ".join(p["areas"]))
        rate = p["rate_gaj"]
        if not rate and p["price"] and s and kind == "plot" and p["price_word"] == "asking":
            r = p["price"] / (s / 9)
            rate = round(r) if 3000 <= r <= 300000 else None
        yield {"id": "y" + p["id"], "src": "yt", "kind": kind, "deal": "rent" if p["deal"] == "Rent" else "buy", "bhk": p["bhk"], "price": p["price"] or (round(rate * s / 9) if rate and s and kind == "plot" else None), "calc": 1 if not p["price"] and rate and s and kind == "plot" else None, "rate": rate,
               "plot": s if kind != "flat" else None, "built": s if kind == "flat" else None, "raw": f"{p['size']:g} {p['unit']}" if p["size"] and not s else None, "road_ft": p["road_ft"], "facing": p["facing"], "title": clean_title(p["title"]), "area": ", ".join(p["areas"][:2]).replace("Kandoli", "Kandoli (near UPES)") or (soc and soc["locality"]) or None, "society": soc and soc["name"], "at_society": 1 if soc else None,
               "lat": round(soc["lat"], 4) if soc else at and round(at[0], 3), "lng": round(soc["lng"], 4) if soc else at and round(at[1], 3),
               "date": p["date"], "by": "dealer", "dealer": clean_title(p["channel"]) or None, "rera": 1 if p["rera"] else None, "url": p["url"]}


def circle_match(areas, rows):
    """Lowest and highest government land rate (rupees per gaj) among places that share an area's name."""
    from circle_rates import skeleton
    words = lambda t: [k for k in (skeleton(w) for w in re.split(r"[^A-Za-z]+", t)) if k]
    table = [(words(re.sub(r"\(.*?\)", "", r[1])), r) for r in rows]
    out = {}
    for a in areas:
        name = re.sub(r"\(.*?\)", "", a).strip().lower()
        w = words(name)
        if not w:
            continue
        # the place must start with the area's name and also look like it when spelled out
        alike = lambda t: difflib.SequenceMatcher(None, name, t[:len(name)].lower()).ratio() >= (0.88 if len("".join(w)) > 2 else 0.95)
        hit = [v for k, r in table if k[:len(w)] == w and (len(k) <= len(w) + 2 or name.endswith("road")) and alike(r[1]) for v in (r[5], r[6]) if v]
        if not hit:  # "Central Hope Town (Selaqui)"
            hit = [r[6] for r in rows if f"({name})" in r[1].lower()]
        if hit:
            out[a] = [round(min(hit) * 0.836), round(max(hit) * 0.836), len(hit)]
    return out


def dedupe(items):
    """The same home posted twice: same kind, deal, price, size, BHK and rounded point. Keeps the newest."""
    seen, out = {}, []
    for x in sorted(items, key=lambda x: x["date"] or "", reverse=True):
        k = (x["src"], x["kind"], x["deal"], x["price"], x["plot"], x["built"], x["bhk"], x["lat"], x["lng"])
        if x["src"] == "mb" and x["price"] and (x["plot"] or x["built"]) and k in seen:
            seen[k]["same"] = seen[k].get("same", 1) + 1
            continue
        seen[k] = x
        out.append(x)
    return out


def main(city, yt=None, dealers=None):
    cfg = json.loads((ROOT.parent / "data" / "cities.json").read_text(encoding="utf-8"))[city]
    lng0, lat0 = cfg["center"]
    s, w, n, e = cfg["bbox"]
    L = json.loads((ROOT / "cache" / f"listings_{city}.json").read_text(encoding="utf-8"))
    areas = json.loads((ROOT.parent / "data" / "dehradun-areas.json").read_text(encoding="utf-8")) if city == "dehradun" else {}
    by_id, names = society_book(json.loads((WEB / f"{city}.json").read_text(encoding="utf-8"))["societies"], areas)
    items = list(from_magicbricks(L, by_id))
    if yt:
        sys.path.insert(0, str(pathlib.Path(dealers or pathlib.Path(yt).parent.parent)))
        from extract import LL
        items += from_youtube(json.loads(pathlib.Path(yt).read_text(encoding="utf-8")), right_places(LL), names)
    items = [x for x in items if not x["lat"] or (s <= x["lat"] <= n and w <= x["lng"] <= e)]
    items = dedupe(items)
    land = Land(ROOT / "cache" / "gov" / "facts.npz")
    places = {}
    for x in items:
        if x["lat"]:
            x["km"] = round(km(lat0, lng0, x["lat"], x["lng"]))
            key = f"{x['lat']:.3f},{x['lng']:.3f}"
            if key not in places:
                places[key] = land.around(x["lat"], x["lng"])
    # what plots go for, area by area
    by = collections.defaultdict(list)
    for x in items:
        if x["kind"] == "plot" and x["deal"] == "buy" and x["rate"] and x["area"]:
            by[x["area"].split(", ")[0]].append(x["rate"])
    rates = {a: [len(v), int(statistics.median(v))] for a, v in sorted(by.items()) if len(v) >= 3}
    items = [{k: v for k, v in x.items() if v is not None} for x in items]
    dates = [x["date"] for x in items if x["src"] == "yt"]
    rows = json.loads((WEB / "gov" / "circle-rates.json").read_text(encoding="utf-8"))["rows"]
    circle = circle_match({x["area"].split(", ")[0] for x in items if x.get("area")}, rows)
    out = {"made": datetime.date.today().isoformat(), "youtube": [min(dates), max(dates)] if dates else None, "plot_rates": rates, "circle": circle, "places": {k: v for k, v in places.items() if v}, "items": items}
    text = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    leak = re.findall(r"(?<![\d.])(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)", re.sub(r'"url":"[^"]*"|"id":"[^"]*"|"price":\d+', "", text))
    if leak:
        sys.exit(f"phone-like numbers in the public file: {len(leak)}")
    (WEB / f"{city}-homes.json").write_text(text, encoding="utf-8")
    c = collections.Counter
    print(len(items), "homes", c(x["src"] for x in items), c(x["kind"] for x in items), c(x["deal"] for x in items))
    print("at their society", c(x["src"] for x in items if "at_society" in x))
    print("on map", sum("lat" in x for x in items), "places", len(places), "low ground over 15%", sum(v["low"] > 15 for v in places.values() if v), "no plan", sum("home" not in v for v in places.values() if v), "| areas with plot rates", len(rates), "circle", len(circle), {k: circle.get(k) for k in ("Thano", "Doiwala", "Bhaniyawala", "Ranipokhri", "Selaqui", "Mothrowala", "Raipur", "Banjarawala", "Rajpur Road")}, "| odd", sum("odd" in x for x in items), "|", len(text) // 1024, "KB")


if __name__ == "__main__":
    main(*sys.argv[1:4])
