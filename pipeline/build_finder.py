"""One file of every property for the finder page: Magicbricks, Square Yards, RealEstateIndia and YouTube dealers.

  PYTHONUTF8=1 uv run --with numpy --with pyproj --with scipy python build_finder.py [youtube details.jsonl]

Reads web/public/data/dehradun-homes.json (from build_homes.py) and the pages kept by portal_crawl.py.
Writes web/public/data/dehradun-finder.json.

How sure is the location (`loc`), judged from evidence, never from the portal's word:
  building  the listing names a society whose own point we have
  named     it names a society or project, but we have no point for it, so it sits at the area's centre
  pin       the portal gives this listing a point of its own, away from the point its neighbours share
  area      only the locality is known
  none      no usable place
No phone number, owner or agent name is kept.
"""
import collections, glob, gzip, html, json, math, re, statistics, sys
from datetime import date, datetime
from pathlib import Path

import build_homes as B
import prospects

HERE = Path(__file__).parent
WEB = HERE.parent / "web/public/data"
CITY_DEFAULT = (30.31888, 78.0264)   # Square Yards puts listings of unrelated areas here: its "somewhere in Dehradun"
CENTRE = (30.3165, 78.0322)
ALIAS = {"gms road": "General Mahadev Singh Road", "shahastradhara road": "Sahastradhara Road", "sahastradhara": "Sahastradhara Road", "haridwar bypass": "Haridwar Bypass Road",
         "ranipokhari": "Ranipokhri", "selakui": "Selaqui", "jakhan rajpur road": "Jakhan", "dehradun cantt": "Garhi Cantt", "kirsali gaon": "Kirsali", "dunga": "Doonga",
         "paundha": "Pondha", "shimla road": "Shimla Bypass Road", "shimla bypass": "Shimla Bypass Road", "paltan bazaar": "Paltan Bazar", "jogiwala chowk": "Jogiwala",
         "hathibarkala": "Hathibarkala Estate", "jolly grant": "Jolly Grant Airport", "east canal road": "Eastern Canal Road", "doon vihar": "Doon Vihar, Jakhan",
         "indira nagar": "INDRA NAGAR", "raipur road": "Raipur", "prem nagar": "Premnagar", "vikas nagar": "Vikasnagar", "purkal": "Purukul Road", "sinola": "Sinaula",
         "johri gaon": "Johri", "rajeshwar nagar": "Rajeshwar Nagar Phase 2", "rajeshwar nagar phase 1": "Rajeshwar Nagar Phase 2", "bhagwantpur": "Bhagwant Pur"}
LONG = {"Shimla Bypass Road", "Sahastradhara Road", "Rajpur Road", "Canal Road", "Haridwar Road", "Mussoorie Road", "Maldevta Road", "Saharanpur Road", "Mussoorie", "Rishikesh"}
OUTSIDE = {"biharigarh"}               # in Saharanpur district, Uttar Pradesh, though sold as Dehradun
tx = lambda t: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", t or ""))).strip()
key = lambda t: B.words(t or "")

VIEWS = [("river", r"river(?:side| side)?[ -](?:view|facing|touch|front)|(?:view|bank)s? of (?:the )?(?:river|ganga|song|yamuna|tons)|ganga (?:view|facing)|riverfront|river nd hill view|river (?:and|&|nd) (?:hill|mountain)[\w ]{0,12}view"),
         ("hills", r"(?:hill|mountain|himalaya\w*|valley|mussoorie|mount|snow|mountainous|peak)s?[ -](?:and valley |valley |& valley )?(?:view|facing)|views? of (?:the )?(?:\w+ )?(?:hill|mountain|himalaya|valley|mussoorie)"),
         ("forest", r"(?:forest|jungle)[ -](?:view|facing|touch|side)|(?:forest|jungle) (?:on|at) (?:the )?back"),
         ("city", r"(?:city|doon)[ -](?:light[s]? )?view"), ("park", r"(?:park|garden)[ -](?:view|facing)")]


def views(text):
    t = re.sub(r"#\S+", " ", (text or "").lower())
    return [k for k, rx in VIEWS if re.search(r"\b(?:" + rx + ")", t)]


def words_of_seller(t, n=150):
    t = B.clean_title(re.sub(r"\brn(?=[A-Z0-9])|(?<=[.\w])rn(?=[A-Z0-9])", " ", t or ""))
    t = re.sub(r"\S*\d[\d\s-]{8,}\d", "", t)
    return (t[:n].rsplit(" ", 1)[0] + "…") if len(t) > n else t


def pages(site):
    for f in sorted(glob.glob(str(HERE / "cache" / site / "*.gz"))):
        yield gzip.decompress(open(f, "rb").read()).decode("utf-8", "replace")


def squareyards():
    seen, kinds = set(), {"Plot": "plot", "Independent House": "house", "Villa": "house", "Builder Floor": "floor", "Apartment": "flat"}
    for s in pages("squareyards"):
        for c in re.split(r'(?=<article class="listing-card)', s)[1:]:
            g = lambda k: html.unescape((re.search(r"(?<![\w-])" + k + r'\s*=\s*"([^"]*)"', c) or [0, ""])[1]).strip()
            i, kind = g("propertyid"), kinds.get(g("data-propertytype"))
            if not i or i in seen or not kind:
                continue
            seen.add(i)
            a = {re.sub(r"^Area\s+", "", tx(k)): tx(v) for k, v in re.findall(r"<dt>(.*?)</dt>\s*<dd[^>]*>(.*?)</dd>", c, re.S)}
            m = re.match(r"([\d.,]+) Sq\.(Yd|Ft|Mt)", g("data-area"))
            size = round(float(m[1].replace(",", "")) * {"Yd": 9, "Ft": 1, "Mt": 10.7639}[m[2]]) if m else None
            bhk = re.match(r"(\d+) BHK", a.get("Config", "") or g("data-propname"))
            v, price = a.get("View", ""), g("data-price")
            try:
                at = (float(g("data-lat")), float(g("data-long")))
            except ValueError:
                at = None
            yield {"id": "s" + i, "src": "sy", "kind": kind, "deal": "buy", "bhk": int(bhk[1]) if bhk else None, "price": int(float(price)) if re.fullmatch(r"[\d.]+", price) else None,
                   "plot": size if kind == "plot" or "Plot Area" in a else None, "built": size if kind != "plot" and "Plot Area" not in a else None,
                   "facing": (a.get("Facing") or "").replace(" Facing", "").replace(" ", "-") or None, "furnished": a.get("Furnishing Status"), "status": a.get("Possession Status"),
                   "area": g("data-sublocalityname"), "society": g("data-projectname") or None, "by": {"Owner": "owner", "CP": "agent"}.get(g("data-user-type"), "agent"),
                   "says": {"Lake View": ["lake"], "Park View": ["park"], "Garden View": ["park"]}.get(v), "url": g("data-url"), "at": at}


def rei_price(t):
    m = re.match(r"₹ ([\d.,]+) (Lac|Cr)", t or "")
    return round(float(m[1].replace(",", "")) * (1e5 if m[2] == "Lac" else 1e7)) if m else None


def realestateindia():
    seen = set()
    for s in pages("realestateindia"):
        for c in re.split(r'(?=<div class="prop-clasified ps-list")', s)[1:]:
            u = re.search(r'data-url="([^"]+/property-detail/([^"]+)-(\d+)\.htm)"', c)
            if not u or u[3] in seen or "-for-sale-" not in u[2]:
                continue
            seen.add(u[3])
            slug = u[2].split("-for-sale-")[0]
            kind = next((k for w, k in (("residential-plot", "plot"), ("farm-house", "house"), ("independent-house", "house"), ("sq-ft-home", "house"), ("agricultural", "farm"), ("builder-floor", "floor"), ("flats", "flat"), ("penthouse", "flat"), ("studio", "flat"),
                                        ("houses", "house"), ("villa", "house")) if w in slug), "commercial")
            t = tx((re.search(r"<h2>(.*?)</h2>", c, re.S) or [0, ""])[1])
            f = {tx(a): tx(b) for a, b in re.findall(r'area-top">(.*?)</span>\s*<span class="area-btm">(.*?)</span>\s*(?:</li>|<)', c, re.S)}
            desc = tx((re.search(r'_data_show">(.*?)<div>', c, re.S) or [0, ""])[1])
            loc = re.search(r" in (.+?)(?:, (?:Dehradun|Saharanpur|Uttarakhand).*| \|.*|,? *$)", t)
            size = f.get("Plot / Land Area") or f.get("Built Up Area") or f.get("Super Area") or f.get("Carpet Area") or ""
            m = re.match(r"([\d.,]+) sq\.?ft(?:\.)?(?: \(([\d.,]+) (Bigha|Acre)\))?", size, re.I)
            sq = round(float(m[1].replace(",", ""))) if m and not m[2] else None
            land = kind in ("plot", "farm", "commercial") and "Plot / Land Area" in f or "Plot / Land Area" in f
            bhk = re.match(r"(\d+) ?bkh", slug)
            old = re.search(r"-(\d+)(?:-(\d+))?-(lac|cr)$", u[2])
            price = rei_price(f.get("Price"))
            posted = re.search(r"Posted on\s*:\s*(\d+ \w+, \d{4})", c)
            by = re.search(r"<span>\s*(Agent|Owner|Builder|Individual)", c)
            yield {"id": "r" + u[3], "src": "rei", "kind": kind, "deal": "buy", "bhk": int(bhk[1]) if bhk and kind in ("house", "flat", "floor") else None, "price": price,
                   "was": round(float(f"{old[1]}.{old[2] or 0}") * (1e5 if old[3] == "lac" else 1e7)) if old and not price else None,
                   "plot": sq if land else None, "built": None if land else sq, "raw": f"{m[2]} {m[3].lower()}" if m and m[2] else None, "facing": f.get("Facing"), "furnished": f.get("Furnishing"),
                   "own": f.get("Ownership"), "area": loc[1].strip(" ,") if loc else None, "society": f.get("Project & Society"), "by": {"Agent": "agent", "Builder": "builder"}.get(by[1] if by else "", "owner" if by else None),
                   "text": words_of_seller(desc), "says": views(desc) or None, "date": datetime.strptime(posted[1], "%d %b, %Y").date().isoformat() if posted else None, "url": u[1], "at": None}


def place_all(items, areas, books, soc_names):
    """Give each new item an area we know, a point and `loc`."""
    known = {key(k): (k, tuple(v)) for k, v in areas.items()}
    def area_of(a):
        for part in [a] + (a or "").split(","):
            k = key(part)
            k = key(ALIAS[k]) if k in ALIAS else k
            if k in known:
                return known[k]
        return None
    shared = collections.defaultdict(collections.Counter)
    for x in items:
        if x["at"]:
            shared[key(x["area"])][(round(x["at"][0], 4), round(x["at"][1], 4))] += 1
    points = collections.Counter()
    for c in shared.values():
        points.update(c)
    out, note = [], collections.Counter()
    for x in items:
        at, raw = x.pop("at"), x["area"]
        if key(raw) in OUTSIDE:
            note["outside Uttarakhand"] += 1
            continue
        hit, p = area_of(raw), at and (round(at[0], 4), round(at[1], 4))
        if p and B.km(*p, *CITY_DEFAULT) < .1:
            p, at = None, None
            note["portal's default point"] += 1
        top = shared[key(raw)].most_common(1)
        centre = hit[1] if hit else (top[0][0] if top and top[0][1] > 1 and B.km(*top[0][0], *CITY_DEFAULT) > .1 else None)
        soc = soc_names.get(key(x["society"])) if x["society"] else None
        if soc and centre and not B.fits(soc, centre[0], centre[1], raw or ""):
            soc = None
        clash = bool(p and hit and B.km(*p, *hit[1]) > (9 if hit[0] in LONG else 5))
        if soc:
            x.update(loc="building", society=soc["name"], lat=round(soc["lat"], 4), lng=round(soc["lng"], 4))
        elif clash:
            x.update(loc="none", clash=f"The portal says {raw} but its map point is {B.km(*p, *hit[1]):.0f} km from there")
            note["name and point disagree"] += 1
        elif p and points[p] == 1 and centre and B.km(*p, *centre) > .15 and all(B.km(*p, *q) > .15 for q, n in shared[key(raw)].items() if n > 1):
            x.update(loc="pin", lat=p[0], lng=p[1])
        elif centre:
            x.update(loc="named" if x["society"] else "area", lat=round(centre[0], 3), lng=round(centre[1], 3))
        else:
            x.update(loc="none")
        x["area"] = hit[0] if hit else tx(raw) or None
        out.append(x)
    return out, note


def right_points(items, fixes, areas):
    """Portals put some localities on a default point. Move them, widen long roads, and drop points that mean nothing."""
    n, moved = collections.Counter(), {key(k): v for k, v in fixes["points"].items()}
    known = {key(k): v for k, v in areas.items()}
    wide, gone = {key(k): v for k, v in fixes["wide"].items()}, {key(k) for k in fixes["unplaced"]}
    for x in items:
        if x["loc"] not in ("area", "named") or not x.get("area"):
            continue
        k = key(x["area"].split(", ")[0])
        if k in moved:
            x["lat"], x["lng"] = round(moved[k][0], 3), round(moved[k][1], 3)
            n["moved to the right place"] += 1
        elif k in gone:
            x.update(loc="none", clash=f"The portal shows {x['area']} only at its default point in the city centre")
            x.pop("lat"), x.pop("lng")
            n["default point removed"] += 1
        elif k in wide:
            x["lat"], x["lng"], x["wide"] = wide[k]
            n["long road or whole town"] += 1
        elif k in known and B.km(x["lat"], x["lng"], *known[k]) < 3:   # one centre for an area, whatever the source
            x["lat"], x["lng"] = round(known[k][0], 3), round(known[k][1], 3)
    return n


def zones(items, S):
    """The 27 areas of the user's own notes that lie inside our map, with measured facts in place of the notes' figures."""
    out = []
    for z in json.load(open(HERE.parent / "data/dehradun-zones.json", encoding="utf-8"))["zones"]:
        lat, lng = z["at"]
        g = S.at(lat, lng, 700)
        r = sorted(x["rate"] for x in prospects.one_voice([x for x in items if x["kind"] == "plot" and x.get("rate") and x.get("lat") and not x.get("wide")]) if B.km(x["lat"], x["lng"], lat, lng) < 2.5)
        z["seen"] = [len(r), r[len(r) // 4], r[len(r) // 2], r[3 * len(r) // 4]] if len(r) >= 5 else [len(r)]
        out.append({**z, "g": g})
    return out


def merge(items):
    """Reposts and the same home on several sites: one entry, every link kept. Needs price and size to agree."""
    order, by = {"mb": 0, "sy": 1, "rei": 2, "yt": 3}, collections.defaultdict(list)
    alone = []
    for x in items:
        size = x.get("plot") or x.get("built")
        (by[(x["deal"], x["kind"], x.get("bhk"), x["price"], size, key(x.get("area")))] if x.get("price") and size and x.get("area") and not x.get("calc") else alone).append(x)
    out = []
    for g in by.values():
        rank = {"building": 0, "pin": 1, "named": 2, "area": 3, "none": 4}
        g.sort(key=lambda x: (rank[x["loc"]], order[x["src"]], -(int((x.get("date") or "0").replace("-", "")))))
        # different named societies are different homes
        while g:
            a, s = g[0], key(g[0].get("society"))
            same = [x for x in g if x is g[0] or key(x.get("society")) in ("", s)]
            g = [x for x in g if x not in same]
            a = dict(a)
            for f in ("date", "facing", "own", "text", "road", "road_ft", "society"):
                a[f] = a.get(f) or next((x[f] for x in same if x.get(f)), None)
            a["date"] = max((x["date"] for x in same if x.get("date")), default=None)
            a["says"] = sorted({v for x in same for v in x.get("says") or []}) or None
            a["same"] = sum(x.get("same") or 1 for x in same)
            also = {}
            for x in same[1:]:
                if x["src"] != a["src"]:
                    also.setdefault(x["src"], x["url"])
            a["also"] = also or None
            out.append(a)
    return out + alone


class Setting:
    """What the ground is like at a point or around an area, from the 25 m grid of gov_layers.py."""

    def __init__(self, land):
        import numpy as np
        from scipy import ndimage
        self.np, self.L, f = np, land, land.f
        self.cell = float(f["cell"])
        self.tree = ndimage.distance_transform_edt(~(f["wood"] | f["protected"])) * self.cell
        self.army = ndimage.distance_transform_edt(~f["reserved"]) * self.cell

    def at(self, lat, lng, r):
        np, f = self.np, self.L.f
        a = self.L.around(lat, lng, r)
        if not a:
            return None
        x, y = self.L.to.transform(lng, lat)
        c, w, n = int((x - f["x0"]) / f["cell"]), int((f["y1"] - y) / f["cell"]), max(1, int(r / self.cell))
        cut = lambda g: g[w - n:w + n + 1, c - n:c + n + 1]
        z0 = float(np.nanmedian(cut(f["z"]))) + 3   # an upper window
        a["river"] = int(round(float(np.median(cut(f["dist"]))), -1))
        a["trees"] = int(round(float(np.median(cut(self.tree))), -1))
        a["army"] = int(round(float(cut(self.army).min()), -1))
        a["slope"] = int(round(float(np.median(cut(f["slope"])))))
        # how high the ground to the north and north-east stands above the horizon
        best = 0.0
        for deg in range(-60, 91, 10):
            d = np.arange(20, 480)          # 0.5 to 12 km
            yy, xx = (w - d * math.cos(math.radians(deg))).astype(int), (c + d * math.sin(math.radians(deg))).astype(int)
            ok = (yy >= 0) & (yy < f["z"].shape[0]) & (xx >= 0) & (xx < f["z"].shape[1])
            if ok.any():
                best = max(best, float(np.degrees(np.arctan2(f["z"][yy[ok], xx[ok]] - z0, d[ok] * self.cell)).max()))
        a["hills"] = round(best, 1)
        # high ground: how far it stands above the land within 2 km
        m = int(2000 / self.cell)
        near = f["z"][max(0, w - m):w + m, max(0, c - m):c + m]
        a["over"] = int(round(z0 - float(np.nanpercentile(near, 25))))
        return a


def main(details=None):
    H = json.load(open(WEB / "dehradun-homes.json", encoding="utf-8"))
    areas = json.load(open(HERE.parent / "data/dehradun-areas.json", encoding="utf-8"))
    soc = json.load(open(WEB / "dehradun.json", encoding="utf-8"))["societies"]
    book, names = B.society_book(soc, areas)
    text = {}
    if details:
        for line in open(details, encoding="utf-8"):
            d = json.loads(line)
            text["y" + d["id"]] = f"{d.get('title') or ''} . {(d.get('description') or '')[:700]}"
    old = []
    for h in H["items"]:
        x = {k: v for k, v in h.items() if k not in ("at_society", "km")}
        x["loc"] = "building" if h.get("at_society") else "none" if "lat" not in h else "named" if h.get("society") else "area"
        x["says"] = views(text.get(h["id"], h.get("title"))) or None
        old.append(x)
    new, notes = [], {}
    for name, rows in (("sy", list(squareyards())), ("rei", list(realestateindia()))):
        placed, n = place_all(rows, areas, book, names)
        notes[name] = {"read": len(rows), **n}
        new += placed
    fixes = json.load(open(HERE.parent / "data/dehradun-place-fixes.json", encoding="utf-8"))
    for x in old + new:
        x["area"] = ", ".join(fixes["same_as"].get(a, a) for a in x["area"].split(", ")) if x.get("area") else None
        if x["loc"] in ("area", "named") and x["area"] and x["area"].split(", ")[0] in fixes["same_as"].values():
            x["lat"], x["lng"] = (round(v, 3) for v in areas[x["area"].split(", ")[0]])
    notes["places"] = right_points(old + new, fixes, areas)
    items = merge(old + new)
    for x in items:
        size = x.get("plot")
        if x["src"] in ("sy", "rei") and x["deal"] == "buy" and x.get("price"):
            rate = round(x["price"] / (size / 9)) if size and x["kind"] in ("plot", "farm", "commercial") else None
            odd = bool(rate and not 1500 <= rate <= 600000) or x["price"] < 300000
            x["rate"], x["odd"] = None if odd else rate, odd or None
        if x.get("lat"):
            x["km"] = round(B.km(x["lat"], x["lng"], *CENTRE))
    land = B.Land(HERE / "cache/gov/facts.npz")
    S, places, near = Setting(land), {}, prospects.Near(land)
    for x in items:
        if not x.get("lat") or x.get("wide"):
            continue
        r = 100 if x["loc"] == "pin" else 250 if x["loc"] == "building" else 700
        k = f"{x['lat']},{x['lng']},{r}"
        if k not in places:
            places[k] = S.at(x["lat"], x["lng"], r)
            if places[k]:
                places[k].update(near.at(x["lat"], x["lng"], r))
        if places[k]:
            x["g"] = k
    places = {k: v for k, v in places.items() if v}
    centres = {**areas, **{a: v[:2] for a, v in fixes["points"].items()}}
    prospects.grid(land, near, [x for x in items if not x.get("clash")], {a: v for a, v in centres.items() if a not in fixes["wide"] and a not in fixes["unplaced"] and a not in fixes["same_as"]})
    rates = collections.defaultdict(list)
    offers = [x for x in items if x["kind"] == "plot" and x.get("rate") and x.get("area") and not x.get("clash")]
    same = collections.Counter((x["src"], x["area"], round(x["rate"], -2)) for x in offers)
    for x in offers:
        n = same[(x["src"], x["area"], round(x["rate"], -2))]
        x["bulk"] = n if n >= 8 else None
    for x in prospects.one_voice(offers):
        rates[x["area"].split(", ")[0]].append(x["rate"])
    channels = collections.Counter(x["dealer"] for x in items if x["src"] == "yt" and x.get("dealer"))
    fans = {B.clean_title(d["channel"]): d.get("channel_follower_count") or 0 for d in map(json.loads, open(details, encoding="utf-8")) if d.get("channel")} if details else {}
    out = {"made": date.today().isoformat(), "youtube": H["youtube"], "notes": notes, "channels": [[c, n, fans.get(c, 0)] for c, n in channels.most_common()],
           "plot_rates": {a: [len(r), round(statistics.median(r))] for a, r in rates.items() if len(r) >= 3}, "circle": H["circle"], "places": places, "zones": zones(items, S), "wide": list(fixes["wide"]), "fixes": {k: v[2] for k, v in fixes["points"].items()},
           "items": [{k: v for k, v in x.items() if v not in (None, "", [])} for x in items]}
    blob = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    leak = [m for x in out["items"] for f in ("title", "text", "area", "society", "dealer") for m in re.findall(r"(?<!\d)(?:\+?91[- ]?)?[6-9]\d{4}[- ]?\d{5}(?!\d)", str(x.get(f) or ""))]
    if leak:
        sys.exit(f"{len(leak)} phone-like numbers left in the text")
    (WEB / "dehradun-finder.json").write_text(blob, encoding="utf-8")
    it = out["items"]
    print(len(old) + len(new), "->", len(it), "after merging;", len(blob) // 1024, "KB; places", len(places))
    print("source", collections.Counter(x["src"] for x in it), "on 2+ sites", sum("also" in x for x in it))
    print("location", collections.Counter(x["loc"] for x in it))
    print("by source", collections.Counter((x["src"], x["loc"]) for x in it))
    print("seller's views", collections.Counter(v for x in it for v in x.get("says", [])))
    print("notes", notes)
    import numpy as np
    for k in ("hills", "over", "river", "trees", "elev"):
        print(k, np.percentile([p[k] for p in places.values()], [5, 25, 50, 75, 90, 95]).round(1))


if __name__ == "__main__":
    main(*sys.argv[1:])
