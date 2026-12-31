"""One list of everyone who sells: YouTube dealers, agents, builders and property firms.

  python firms.py C:/Projects/House/dealers      run after dealers.py, directory_crawl.py, rera_projects.py and firm_sites.py

Adds `firms` to the PRIVATE contacts.json. Two entries become one only when the phone or the exact name matches, and two YouTube channels are never joined.
A builder's properties are the ones listed in its projects. Owners are never included.
"""
import collections, datetime, gzip, html, json, re, sys
from pathlib import Path

HERE = Path(__file__).parent; WEB = HERE.parent / "web/public/data"
rd = lambda p: json.loads(Path(p).read_text(encoding="utf-8"))
REGION = re.compile(r"(?i)dehradun|mussoorie|rishikesh|doiwala|vikas ?nagar|selaqui|sahaspur|herbertpur|raiwala")
GENERIC = {"", "property", "dehradunproperty", "realestate", "propertydealer", "doonproperty", "properties", "dkestate", "doonrealestate", "builder"}
PERSON = re.compile(r"(?i)^(mr|mrs|ms|shri|smt|capt|col|dr)\b\.?")


def key(s):
    s = re.sub(r"(?i)\b(pvt|private|ltd|limited|limied|llp|lp|p|m/s|the|india|co|company)\b|&|\band\b", " ", re.sub(r"(?i)[().]|\bcorporation\b", lambda m: "corp" if len(m[0]) > 1 else " ", s or ""))
    k = re.sub(r"[^a-z0-9]", "", s.lower()); return "" if k in GENERIC or len(k) < 5 else k


def project_key(s):
    k = re.sub(r"[^a-z0-9]", "", re.sub(r"(?i)\b(the|project|phase|housing|apartments?|residency by.*)\b", " ", s or "").lower()); return k if len(k) >= 6 else ""


first = lambda s: re.sub(r"[^a-z0-9 ]", " ", s.lower()).split()[:1]


def tidy(s):
    s = re.sub(r"\s+", " ", html.unescape(s or "")).strip(" ,"); s = re.sub(r"(?i)^m/s\.?\s*", "", s)
    return re.sub(r"\b(Llp|Uk|Ups|Mdda|Gtm|Dk|Nk|Sk|Ds)\b", lambda m: m[0].upper(), s.title()) if s.isupper() or s.islower() else s


def join(entries):
    """Merge entries (first wins the name). Each: name, kind, phones, ids, proj, web, page, yt, reg, year, addr, lat, lng, place."""
    share = collections.defaultdict(set)
    for e in entries:
        for p in e["phones"]: share[p].add(key(e["name"]) or e["name"])
    rows, by_name, by_phone = [], {}, {}
    for e in entries:
        k = key(e["name"]); hit = by_name.get(k) if k else None
        if hit is None: hit = next((by_phone[p] for p in e["phones"] if p in by_phone and len(share[p]) <= 3), None)   # a number many firms give is a consultant's
        if hit is not None and by_name.get(k) != hit and "builder" in rows[hit]["kinds"] and e["kind"] == "builder" and first(e["name"]) != first(rows[hit]["name"]): hit = None   # two builders with one phone: often the same consultant
        if hit is not None and e.get("yt") and rows[hit].get("yt"): hit = None
        if hit is None:
            rows.append({"name": e["name"], "kinds": [], "phones": [], "ids": [], "proj": [], "also": []}); hit = len(rows) - 1
        r = rows[hit]
        if key(e["name"]) != key(r["name"]) and e["name"] not in r["also"]: r["also"].append(e["name"])
        for f, v in (("kinds", [e["kind"]]), ("phones", e["phones"]), ("ids", e.get("ids") or []), ("proj", e.get("proj") or [])): r[f] += [x for x in v if x not in r[f]]
        for f in ("yt", "web", "page", "reg", "year", "addr", "lat", "lng", "place"):
            if e.get(f) and not r.get(f): r[f] = e[f]
        if k: by_name.setdefault(k, hit)
        for p in e["phones"]: by_phone.setdefault(p, hit)
    return rows


def main():
    priv = Path(sys.argv[1]); book = rd(priv / "contacts.json"); extra = rd(priv / "extra_phones.json"); yt = rd(WEB / "dealers.json")["rows"]; items = rd(WEB / "dehradun-finder.json")["items"]; have = {h["id"] for h in items}
    for n, p in extra["phones"].items(): book["phones"].setdefault(n, p)
    for i, p in extra["video"].items(): book["video"].setdefault(i, p)
    bare = lambda s: re.sub(r"[^0-9a-zऀ-ॿ]", "", s.lower()); E = []
    sites = {}
    for s in rd(HERE / "cache/firm_sites.json"):
        if "err" in s or not s.get("dehradun"): continue
        sites.setdefault(key(s["name"]) or s["name"], {"web": s["url"], "phones": [p for p in [*s["tel"], *s["text"]] if len(set(p)) > 3 and p not in ("9876543210",) and not p.endswith(("00000652", "00000662", "0000025", "0000273"))][:2], "name": s["name"]})
    site = lambda n: sites.get(key(n) or n, {})
    names = [d["name"] for d in yt] + [n for n in extra["urls"]]
    for n in names:
        if n not in extra["news"]: E.append({"name": n, "kind": "dealer", "yt": n, "phones": book["phones"].get(n, []), "web": site(n).get("web")})
    # sellers named on RealEstateIndia's listing pages
    own, prof = collections.defaultdict(list), {}
    for f in (HERE / "cache/realestateindia").glob("*.gz"):
        for c in gzip.open(f).read().decode("utf-8", "replace").split('class="prop-clasified ps-list"')[1:]:
            p = re.search(r'cal_user_info_name">\s*<a href="([^"]+/profile/[^"]+?-(\d+)/)"[^>]*>(.*?)</a>', c)
            if p:
                prof[p[2]] = (tidy(re.sub("<[^>]+>", "", p[3])), p[1])
                for i in set(re.findall(r"property-detail/[^\"]*?-(\d+)\.htm", c)):
                    if "r" + i in have and "r" + i not in own[p[2]]: own[p[2]].append("r" + i)
    D = {d["id"]: d for d in rd(HERE / "cache/directory.json")}
    for i, (n, u) in prof.items(): D.setdefault(i, {"id": i, "name": n, "url": u, "place": "", "web": None, "kind": "agent"})
    for i, d in sorted(D.items(), key=lambda x: -len(own.get(x[0], []))):
        if own.get(i) or d["web"] and sites.get(key(d["name"]) or d["name"]) or REGION.search(d["place"]):
            s = site(d["name"]); E.append({"name": tidy(d["name"]), "kind": d["kind"], "phones": s.get("phones", []), "web": s.get("web"), "page": d["url"], "ids": own.get(i, []), "place": re.sub(r"\s*Dehradun$", "", d["place"]).strip()})
    # agents and builders on Magicbricks: never owners
    G = collections.defaultdict(list)
    for x in rd(HERE / "cache/listings_dehradun.json"):
        if x["seller_type"] in ("Agent", "Builder") and "m" + x["id"] in have: G[(x["company"] or x["seller"] or "").strip(), x["seller_type"].lower()].append("m" + x["id"])
    for (n, k), ids in G.items():
        if n: E.append({"name": tidy(n), "kind": k, "phones": [], "ids": ids})
    E.append({"name": "Square Yards", "kind": "agent", "phones": [], "web": "https://www.squareyards.com/", "ids": [h["id"] for h in items if h["src"] == "sy" and h.get("by") == "agent"]})
    # builders: RERA promoters, then developers named with each society
    R = collections.defaultdict(list)
    for r in rd(HERE / "cache/rera_projects.json"):
        if not r["revoked"] and "Authority" not in (r["ftype"] or ""): R[key(r["firm"]) or r["firm"]].append(r)
    for g in R.values():
        s = site(g[0]["firm"]); E.append({"name": tidy(g[0]["firm"]), "kind": "builder", "phones": list(dict.fromkeys([*s.get("phones", []), *[r["phone"] for r in g if r["phone"]]]))[:2], "web": s.get("web"), "reg": g[0]["reg"], "proj": [tidy(r["project"]) for r in g], "addr": tidy(g[0]["address"])})
    B = collections.defaultdict(list)
    for s in rd(WEB / "dehradun.json")["societies"]:
        if s["developer"]: B[key(s["developer"]) or s["developer"]].append(s)
    for g in B.values(): s = site(g[0]["developer"]); E.append({"name": tidy(g[0]["developer"]), "kind": "builder", "phones": s.get("phones", []), "web": s.get("web"), "proj": [tidy(x["name"]) for x in g]})
    for s in sites.values(): E.append({"name": s["name"], "kind": "builder" if re.search(r"(?i)develop|build|construct", s["name"]) else "agent", "phones": s["phones"], "web": s["web"]})
    for o in book["offices"]:
        if o["kind"] == "rera": E.append({"name": tidy(o["name"]), "kind": "agent", "phones": [o["phone"]] if o["phone"] else [], "reg": o.get("reg"), "year": o.get("year"), "addr": o["address"], "lat": o.get("lat"), "lng": o.get("lng")})
    E.sort(key=lambda e: 0 if e.get("yt") else 1)
    rows = join(E)
    soc = collections.defaultdict(list)
    for h in items:
        if h.get("society"): soc[project_key(h["society"])].append(h["id"])
    for r in rows:
        if "builder" in r["kinds"]:
            seen = set(); r["proj"] = [p for p in r["proj"] if not ((project_key(p) or p) in seen or seen.add(project_key(p) or p))]
            r["pids"] = [i for p in r["proj"] if project_key(p) for i in soc.get(project_key(p), []) if i not in r["ids"]]   # in its projects, but listed by someone else
    urls = {**{d["name"]: d["url"] for d in yt}, **extra["urls"]}; out = []
    for r in rows:
        if r.get("yt"): r["ch"] = urls[r["yt"]]
        out.append({k: v for k, v in r.items() if v not in (None, [], "")})
    book["firms"] = out; book["made"] = datetime.date.today().isoformat(); book["news"] = extra["news"]
    (priv / "contacts.json").write_text(json.dumps(book, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(len(E), "entries became", len(out), "| kinds", collections.Counter(k for r in out for k in r["kinds"]), "| phone", sum(bool(r.get("phones")) for r in out), "| with properties", sum(bool(r.get("ids") or r.get("pids") or r.get("yt")) for r in out), "of those with phone", sum(bool(r.get("phones")) for r in out if r.get("ids") or r.get("pids") or r.get("yt")), "| website", sum("web" in r for r in out), "| bytes", (priv / "contacts.json").stat().st_size)
    print("joined by phone or name:", [(r["name"], r["also"][:3]) for r in out if r.get("also")][:45])


if __name__ == "__main__": main()
