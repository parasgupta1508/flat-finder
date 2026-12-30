"""Upcoming projects, government notices and MDDA illegal-plotting cases for the map.

usage: PYTHONUTF8=1 python gov_news.py fetch    reads the official pages, prints what is new since the last run
       PYTHONUTF8=1 python gov_news.py build    writes web/public/data/gov/news.json

Projects and notices are written by hand in data/dehradun-projects.json, each with its date and source, because status
needs a human reading. Cases come straight from MDDA. People named in a case are never copied, only the place.
"""
import concurrent.futures
import datetime
import difflib
import html
import json
import math
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).parent
CACHE = ROOT / "cache" / "watch"
MDDA = "https://mddaonline.in/index.php"
CASE_PAGES = {"dehradun": f"{MDDA}/dehradun-demolition/", "parwadoon": f"{MDDA}/parwadoon/", "pachwadoon": f"{MDDA}/pachwadoon-demolition/", "rishikesh": f"{MDDA}/risihikesh/"}
WATCH = {
    "MDDA news": "https://mddaonline.in/wp-json/wp/v2/posts?categories=56&per_page=30&_fields=link,title",
    "MDDA tenders": f"{MDDA}/mdda-tenders/",
    "MDDA approved layouts": f"{MDDA}/approved-layouts/",
    "MDDA illegal plotting lists": f"{MDDA}/illegal-unauthorized-plotting/",
    "MDDA master plan": f"{MDDA}/master-plan/",
    "Circle rates, Dehradun": "https://registration.uk.gov.in/document-category/dehradun-district/",
    "District administration": "https://dehradun.nic.in/",
    "Town and country planning": "https://tcp.uk.gov.in/",
    "Housing and urban development (UHUDA)": "https://uhuda.uk.gov.in/",
    "Public works (PWD)": "https://pwd.uk.gov.in/",
}


def text(t):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", re.sub(r"(?s)<(script|style|nav|header|footer).*?</\1>", "", t)))).strip()


def get(url):
    r = subprocess.run(["curl", "-sL", "-m", "45", "--retry", "1", "-A", "Mozilla/5.0 (compatible; site-check)", "-w", "\n%{http_code}", url], capture_output=True)
    body, _, code = r.stdout.decode("utf-8", "replace").rpartition("\n")
    return body if code == "200" else None


def parse_cases(page):
    """Case number, order date, kind and site address. The defendant's name is skipped on purpose."""
    out = []
    for part in re.split(r"(?=Case No\s*:)", text(page))[1:]:
        g = lambda a, b: ((re.search(a + r"\s*:?\s*(.*?)\s*" + b, part) or ["", ""])[1]).strip()
        d = re.fullmatch(r"(\d\d)-(\d\d)-(\d{4})", g("Order Date", r"(?:Unauthorized|Site|$)"))
        out.append({"case": g("Case No", "Defendant Name"), "date": f"{d[3]}-{d[2]}-{d[1]}" if d else None, "type": g("Construction Details", "Site Address"), "address": g("Site Address", r"(?:Order Copy|Read more|$)").strip(" ,.")})
    return out


def is_plotting(c):
    return "plotting" in c["type"].lower() or c["case"].startswith("L")


def links(page):
    if page.lstrip().startswith("["):
        return {x["link"]: text(x["title"]["rendered"]) for x in json.loads(page)}
    page = re.sub(r"(?s)<(script|style).*?</\1>", "", page)
    return {h: text(a)[:140] for h, a in re.findall(r'(?s)<a[^>]+href="(https?://[^"#]+|/[^"#]+)"[^>]*>(.*?)</a>', page) if len(text(a)) > 7 or ".pdf" in h.lower()}


def fetch():
    CACHE.mkdir(parents=True, exist_ok=True)
    seen_file = CACHE / "seen.json"
    seen = json.loads(seen_file.read_text(encoding="utf-8")) if seen_file.exists() else {}
    urls = {**{f"cases {k}": u for k, u in CASE_PAGES.items()}, **WATCH}
    with concurrent.futures.ThreadPoolExecutor(6) as ex:
        pages = dict(zip(urls, ex.map(get, urls.values())))
    failed = [k for k, v in pages.items() if not v]
    old = {(c["case"], c["address"]): c for c in (json.loads((CACHE / "cases.json").read_text(encoding="utf-8")) if (CACHE / "cases.json").exists() else [])}
    cases = dict(old)
    for k in CASE_PAGES:
        for c in parse_cases(pages[f"cases {k}"] or ""):
            cases[(c["case"], c["address"])] = c
    new = [c for k, c in cases.items() if k not in old]
    (CACHE / "cases.json").write_text(json.dumps(list(cases.values()), ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"MDDA cases {len(cases)}, new {len(new)}, new illegal plotting {sum(map(is_plotting, new))}")
    for name in WATCH:
        if not pages[name]:
            continue
        now = links(pages[name])
        fresh = {u: t for u, t in now.items() if u not in seen.get(name, {})} if name in seen else {}
        print(f"{name}: {len(now)} links, {'first look' if name not in seen else f'{len(fresh)} new'}")
        for u, t in list(fresh.items())[:25]:
            print("   NEW", t or "(no title)", u)
        seen[name] = {**seen.get(name, {}), **now}
    seen_file.write_text(json.dumps(seen, ensure_ascii=False), encoding="utf-8")
    print("FAILED TO OPEN:", ", ".join(failed) if failed else "none")


# ---------- where a case is ----------
SPELL = {"maafi": "mafi", "majrigrant": "majri grant", "pondha": "paundha", "phoolsani": "phulsani", "phulsaini": "phulsani", "pulsaini": "phulsani", "bidhauli": "bidholi", "ranipohri": "ranipokhri", "sahstradhara": "sahastradhara", "purukul": "purkul", "dhoolkot": "dhulkot",
         "bhudpur": "bhurpur", "khusalpur": "khushal pur", "kunwawala": "kuanwala", "bansiwala": "banshiwala", "lakhaud": "lakhond", "lakhaund": "lakhond", "bardipur": "badripur", "santor": "santaur", "kotda": "kotra", "kohlupani": "kolhupani", "mohkhampur": "mohkampur", "natthuwala": "nathuwawala"}
# places the area list lacks, from OpenStreetMap or from the wider area named in MDDA's own address
EXTRA = {"majri grant": "Mazri Grant", "paundha": "Pondha", "phulsani": "Phulsani", "purkul": "Purukul Road", "bullawala": (30.156, 78.084), "harbhajwala": (30.294, 77.964), "simlas": "Dudhli", "simlash": "Dudhli", "jhabrawala": "Doiwala", "ghisarpadi": "Doiwala", "listrabad": "Ranipokhri", "listrabaad": "Ranipokhri", "ghamandpur": "Ranipokhri",
         "baksarwala": "Bhaniyawala", "badasigrant": "Thano", "vaishakwali": "Kandhauli", "kandoli": "Kandhauli", "chandani chowk": "Bhurpur", "sahastradhara road": "Sahastradhara Road", "jhandoda": "Dudhli", "jhadond": "Dudhli", "bhimawala": "Vikasnagar", "ranjhawala": "Raipur", "kalyanpur selaqui": "Selaqui"}
# same name as a known place somewhere else in the district, so these stay off the map
UNSURE = {"badwala", "mednipur", "jogiwala mafi", "badkali"}
ROADS = {"shimla bypass road", "sahastradhara road", "haridwar road", "raipur road", "rajpur road", "turner road", "saharanpur road", "canal road", "ring road", "new road", "mussoorie road", "dunga road", "langha road", "subhash road"}
COMMON = {"shanti vihar", "krishna vihar", "shastri nagar", "adarsh nagar", "ganga nagar", "bank colony", "phase 2 vidya vihar", "sainik colony", "ganesh vihar", "ram vihar", "new road", "bhagat singh colony", "haripur"}


def spot(address, places):
    """(area, lat, lng) of the most exact known place in an address: a village first, a main road only if nothing else fits."""
    a = re.sub(r"[^a-z0-9 ]+", " ", address.lower())
    a = re.sub(r"\s+", " ", a)
    for w, r in SPELL.items():
        a = re.sub(rf"\b{w.strip()}\b", r.strip(), a)
    if any(re.search(rf"\b{u}\b", a) for u in UNSURE):
        return None
    names = {k.lower(): (k, *v) for k, v in places.items()}
    for k, v in EXTRA.items():
        if v:
            names[k] = (k.title(), *v) if isinstance(v, tuple) else (v, *places[v]) if v in places else None
    hits = [(k in ROADS, k in COMMON, k not in EXTRA, a.find(k), -len(k), k) for k, v in names.items() if v and len(k) > 3 and re.search(rf"\b{re.escape(k)}\b", a)]
    if hits:
        return names[min(hits)[-1]]
    words = a.replace("dehradun", "").split()
    close = [(difflib.SequenceMatcher(None, w, k).ratio(), k) for w in words if len(w) > 5 for k in names if names[k] and " " not in k and k[:3] == w[:3]]
    best = max(close, default=(0, ""))
    return names[best[1]] if best[0] >= 0.88 else None


def lines(kind):
    """Lines a project follows, from OpenStreetMap, simplified to about 20 m."""
    osm = json.loads((CACHE / "osm.json").read_text(encoding="utf-8"))["elements"] + json.loads((CACHE / "places.json").read_text(encoding="utf-8"))["elements"]
    name, box = kind["osm"], kind["box"]  # box: south, west, north, east
    out = []
    for e in osm:
        t = e["tags"]
        if e["type"] != "way" or not (name in t.get("name", "") if kind["by"] == "name" else t.get("ref") == name):
            continue
        run, pts = [], [(p["lat"], p["lon"]) for p in e["geometry"]]
        for i, (y, x) in enumerate(pts):
            ok = box[0] <= y <= box[2] and box[1] <= x <= box[3]
            if ok and (not run or i == len(pts) - 1 or math.dist(run[-1], (y, x)) > 0.0002):
                run.append((y, x))
            elif not ok and run:
                out.append(run); run = []
        out.append(run)
    return [[[round(x, 5), round(y, 5)] for y, x in r] for r in out if len(r) > 1]


def build(places):
    src = json.loads((ROOT.parent / "data" / "dehradun-projects.json").read_text(encoding="utf-8"))
    projects = []
    for p in src["projects"]:
        q = {k: v for k, v in p.items() if k != "line"}
        if p.get("line"):
            q["line"] = [s for part in p["line"] for s in lines(part)]
            if not q["line"]:
                sys.exit(f"no line found for {p['id']}")
        projects.append(q)
    cases, lost = [], []
    for c in json.loads((CACHE / "cases.json").read_text(encoding="utf-8")):
        if not is_plotting(c):
            continue
        s = spot(c["address"], places)
        x = {"case": c["case"], "date": c["date"], "address": re.sub(r"[, ]+(Distt\.?-? ?)?Dehradun\.?$", "", c["address"]) or None}
        if s:
            x |= {"area": s[0], "lat": round(s[1], 3), "lng": round(s[2], 3)}
        else:
            lost.append(c["address"])
        cases.append(x)
    cases.sort(key=lambda c: c["date"] or "", reverse=True)
    out = {"made": datetime.date.today().isoformat(), "projects": projects, "notices": src["notices"], "cases": cases}
    t = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    if re.search(r"(?<!\d)[6-9]\d{9}(?!\d)", t):
        sys.exit("phone-like number in the public file")
    (ROOT.parent / "web" / "public" / "data" / "gov" / "news.json").write_text(t, encoding="utf-8")
    print(len(projects), "projects", len(src["notices"]), "notices", len(cases), "cases,", len(lost), "not placed", len(t) // 1024, "KB")
    return cases, lost


def known_places():
    f = ROOT.parent / "data" / "dehradun-areas.json"
    return json.loads(f.read_text(encoding="utf-8"))


if __name__ == "__main__":
    fetch() if sys.argv[1] == "fetch" else build(known_places())
