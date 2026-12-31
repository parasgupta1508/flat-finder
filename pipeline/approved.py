"""Which colonies and projects are on an official approved list, and which adverts only say so.

  PYTHONUTF8=1 uv run --offline --with pymupdf --with numpy --with pyproj python approved.py [fetch]     # after build_finder.py

Official lists, saved in cache/gov by `fetch`:
  MDDA approved layouts     https://mddaonline.in/index.php/approved-layouts/   (two PDFs)
  RERA registered projects  https://uttarakhandrera.uk.gov.in/viewRegisteredProjects
  MDDA approved plans       https://mddaonline.in/index.php/approved-maps/      (names of colonies; run mdda_plans.py first)
Sellers' own claims: Magicbricks' "approved by" field, and the words of the advert or video.
Writes web/public/data/gov/approved.json: the colonies, and for each advert the colonies it names (`match`) or the claim it makes (`says`).
Names of private people in the MDDA list are left out; colonies, societies and companies are kept.
"""
import collections, concurrent.futures, datetime, gzip, html, json, pathlib, re, subprocess, sys
import build_homes as H, gov_news as G
from mb_listings import cards
HERE = pathlib.Path(__file__).resolve().parent
GOV, WEB = HERE / "cache" / "gov", HERE.parent / "web" / "public" / "data"
MDDA_PAGE, RERA_PAGE = "https://mddaonline.in/index.php/approved-layouts/", "https://uttarakhandrera.uk.gov.in/viewRegisteredProjects"
COLONY = re.compile(r"colony|enclave|vihar|\blok\b|valley|estate|society|samiti|greens?\b|heights|residen|city|nagar|puram|garden|homes|association", re.I)
FIRM = re.compile(r"pvt|private|ltd|llp|developer|builder|infra|realt|construct|project|resort|properties|company|hospitality|estates", re.I)
# spellings in the lists that the area list writes differently
SPELL = [(r"p[ao]u?o?ndha", "Pondha"), (r"sehaspur", "Sahaspur"), (r"s ?u ?d ?d ?h ?o ?w ?a ?l ?a", "Sudhowala"), (r"niranjan pur", "Niranjanpur"), (r"hathi barkala", "Hathibarkala"), (r"sh?a[hs]?a?s?tradhara", "Sahastradhara")]
# villages the area list lacks. No point: the middle of the projects there whose own point is known.
VILLAGE = {"Dhoran Khas": (r"dhoran ?khas",), "Tarla Nagal": (r"tarla\W*nagal",), "Sewla Kalan": (r"sewa?la ?kala",), "Brahman Gaon": (r"brahman ?gaon", 30.4006, 78.0737), "Sinola": (r"sin(?:o|au)la",), "Guniyal Gaon": (r"guniyal ?gaon",), "Thani Gaon": (r"thani ?gaon",),
           "Khurawa": (r"khura[vw]a",), "Etan Bagh": (r"etan ?bagh",), "Johri Gaon": (r"joh[ar]di",), "Nali Kalan": (r"nali ?kalan", 30.4218, 78.1598), "Chandroti": (r"chandroti", 30.3824, 78.0645)}   # from OpenStreetMap; Brahman Gaon from Mayfair Highlands, which stands there
def tidy(t):
    t = re.sub(r"\(.*?\)|\b(m/s|sh|smt|mr|mrs|ms)\b\.?", " ", re.sub(r"\b(through|thru|tu ya)\b.*", "", t, flags=re.I), flags=re.I)
    if FIRM.search(t.split("&")[0]) and "&" in t and not FIRM.search(t.split("&", 1)[1]): t = t.split("&")[0]   # a person named after the firm
    t = re.sub(r"\s+", " ", t).strip(" .,-&")
    t = re.sub(r"(?i)\b(colony) \w+$", r"\1", t)   # a person named after the colony
    t = t.title() if t.isupper() or t.islower() else t
    return re.sub(r"\b(I{1,3}|Iv|Vi{0,3}|Llp|Lig|Mig|Lic)\b", lambda m: m[0].upper(), t.replace("'S ", "'s "), flags=re.I) if t else t
norm = lambda t: " ".join(re.sub(r"\b(phase|ph|block|tower|part|extension|extn)\b\s*-?\s*([ivx]+|[a-z]|\d+)?\b|\bproject\b|\b(the|by)\b", " ", re.sub(r"[^a-z0-9]+", " ", t.lower())).split())


def fetch():
    get = lambda u, f: (f.parent.mkdir(parents=True, exist_ok=True), subprocess.run(["curl", "-sfL", "-m", "55", "-A", "Mozilla/5.0", u, "-o", str(f)], check=True))
    get(RERA_PAGE, GOV / "rera" / "old.html"); get(MDDA_PAGE, GOV / "layouts" / "page.html")
    links = dict.fromkeys(re.findall(r'https://[^"]+/Layouts?[^"/]*\.pdf', (GOV / "layouts" / "page.html").read_text(encoding="utf-8")))
    for i, u in enumerate(links): get(u, GOV / "layouts" / f"list{i}.pdf")
    print(list(links))


def day(t):
    t = t.replace("‐", "-").strip()
    for f in ("%Y-%m-%d", "%d/%m/%Y", "%m/%d/%Y", "%d-%m-%Y"):
        try: return datetime.datetime.strptime(t, f).date().isoformat()
        except ValueError: pass


def layouts():
    """The MDDA lists changed their columns over the years, so columns are read by what is in them."""
    files = sorted((GOV / "layouts").glob("l*.pdf")); done = GOV / "layouts" / "rows.json"   # reading the tables takes a minute, so keep them
    if done.exists() and all(done.stat().st_mtime > f.stat().st_mtime for f in files): return json.loads(done.read_text(encoding="utf-8"))
    import pymupdf
    out = {}
    for f in files:
        for page in pymupdf.open(f):
            for t in page.find_tables().tables:
                for r in t.extract():
                    r = [re.sub(r"\s+", " ", (c or "").replace("‐", "-")).strip() for c in r]
                    if len(r) < 8 or not re.match(r"L[-/]\d", r[1]): continue
                    no, rest = r[1], r[2:]
                    old = len(r) > 14 or re.match(r"L-\d+/(\d\d-\d\d|\d{4}|\d\d)(-RE\d)?$", no) and any(re.match(r"\d+/\d+/(19|20)\d\d$|\d\d-\d\d-\d{4}$", c) for c in r[10:12])
                    who, rest = next((c for c in rest if c), ""), [c for c in rest if c]
                    nums = [float(c) for c in rest if re.fullmatch(r"\d+(\.\d+)?", c)]
                    text = [c for c in rest[1:] if re.search(r"[A-Za-z]{4}", c) and not re.fullmatch(r"(Residential Layouts?|Single Dwelling Unit|Layout Approval|Group Housing|CHECK)", c, re.I)]
                    dates = [d for d in map(day, rest) if d]
                    site = (r[4] if old else " ".join(text)).strip()
                    if old: area, plots = (float(r[6]) if re.fullmatch(r"[\d.]+", r[6]) else None), (int(r[7]) if r[7].isdigit() else None)
                    else: area, plots = max(nums, default=None), None
                    base = re.sub(r"[-/]?RE-?\d+$", "", no).replace("L/", "L-").rstrip("-/")
                    kh = " ".join(c for c in rest[1:] if re.search(r"\d", c) and not day(c) and not re.fullmatch(r"[\d.]+", c))
                    x = {"no": no, "who": who, "site": site, "area": area, "plots": plots, "date": max(dates, default=None), "kh": kh}
                    if base not in out or (x["date"] or "") >= (out[base]["date"] or ""): out[base] = x   # a revised layout replaces the first one
    done.write_text(json.dumps(list(out.values()), ensure_ascii=False), encoding="utf-8")
    return list(out.values())


def projects():
    T = lambda t: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", t))).strip()
    out = []
    for b in (GOV / "rera" / "old.html").read_text(encoding="utf-8", errors="replace").split("defalter_result_list")[1:]:
        n, p, td, reg = re.search(r"Project:\s*</span>(.*?)</h1>", b, re.S), re.findall(r"<p>(.*?)</p>", b, re.S), [T(x) for x in re.findall(r"<td>(.*?)</td>", b, re.S)], re.search(r"UKREP\d+", b)
        at = T(p[0]) if p else ""
        if n and reg and re.search(r"dehradun|rishikesh|doiwala|vikas ?nagar|mussoorie|selaqui", re.sub(r"dehradun road", "", at, flags=re.I), re.I) and not re.search(r"haridwar, uttarakhand|roorkee|tehri", at, re.I):
            out.append({"reg": reg[0], "name": T(n[1]), "site": at, "type": td[2] if len(td) > 2 else "", "flag": td[3] if len(td) > 3 else ""})
    return out


khasra = lambda t: {x for x in re.findall(r"\b\d{2,4}(?:/\d{1,3})?\b", re.sub(r"20\d\d-\d\d|248\d{3}|UKREP\d+", " ", t))}


def claims_of(f):
    """Adverts on one saved Magicbricks page: id, says approved by MDDA, project's RERA number."""
    try: page = gzip.open(f, "rt", encoding="utf-8", errors="replace").read()
    except OSError: return []
    if '"appovedAuthC"' not in page and '"reraId"' not in page: return []
    return [(str(o["id"]), "MDDA" == str(o.get("appovedAuthC") or "").strip(), (re.findall(r"UKREP\d+", json.dumps(o)) or [None])[0]) for o in cards(page).values()]


def main():
    areas = json.loads((HERE.parent / "data" / "dehradun-areas.json").read_text(encoding="utf-8"))
    soc = json.loads((WEB / "dehradun.json").read_text(encoding="utf-8"))["societies"]
    F = json.loads((WEB / "dehradun-finder.json").read_text(encoding="utf-8"))["items"]
    socs = {norm(s["name"]): s for s in soc if s["lat"] and not s["loc_approx"] and len(norm(s["name"])) > 5}
    rows, by = [], {}
    def place(x, name, site):
        k = norm(name or "")
        s = socs.get(k) or (next((v for n, v in socs.items() if f" {k} " in f" {n} " or (" " in n and f" {n} " in f" {k} ")), None) if " " in k else None)
        for p, w in SPELL: site = re.sub(p, w, site, flags=re.I)
        v = next((v for v, z in VILLAGE.items() if re.search(z[0], site, re.I)), None)
        a = (v, *VILLAGE[v][1:]) if v and len(VILLAGE[v]) > 1 else None if v else G.spot(re.sub(r"pargana|paragana|tehsil|distt?\.?|central doon|(pachh?wa|parwa|paschim|western|eastern) ?-?doon", " ", site, flags=re.I), areas)
        if s and (not a or H.km(s["lat"], s["lng"], a[1], a[2]) < 6): return {**x, "area": v or (a or (s["locality"],))[0], "lat": round(s["lat"], 5), "lng": round(s["lng"], 5), "exact": 1}
        return {**x, "area": a[0], "lat": round(a[1], 4), "lng": round(a[2], 4)} if a else {**x, "area": v} if v else x
    for p in projects():
        name = tidy(p["name"])
        rows.append(place({"id": p["reg"], "rera": p["reg"], "name": name, "type": p["type"], "site": p["site"], "date": f"20{p['reg'][7:9]}-{p['reg'][5:7]}", **({"flag": p["flag"]} if p["flag"] else {})}, name, p["name"] + " " + p["site"]))
    joined = 0
    for l in layouts():
        named = l["who"] if (COLONY.search(l["who"]) or FIRM.search(l["who"])) else ""
        named = tidy(named)
        q = place({}, named, l["site"] + " " + l["kh"])
        ks = khasra(l["site"] + " " + l["kh"])
        # the same land on both lists: same village, and most of the shorter list of land-parcel numbers in common
        same = next((r for r in rows if r.get("rera") and not r.get("mdda") and r.get("area") and r["area"] == q.get("area") and len(k := khasra(r["site"])) and len(k & ks) >= max(1, 0.6 * min(len(k), len(ks))) and (len(k & ks) > 1 or any(int(z.split("/")[0]) > 300 for z in k & ks))), None)
        extra = {"mdda": l["no"], "plots": l["plots"], "acres": round(l["area"] / 4046.86, 1) if l["area"] and l["area"] > 900 else None}
        if same: same.update({k: v for k, v in extra.items() if v}); joined += 1; continue
        name = named or f"Layout in {q.get('area') or 'Dehradun'}"
        rows.append({"id": l["no"], **{k: v for k, v in extra.items() if v}, "name": name, "date": l["date"], **q, **({"firm": 1} if named and not COLONY.search(named) else {})})
    # the colony's own name, from MDDA's yearly lists of approved building plans (see mdda_plans.py)
    num = lambda t: re.sub(r"[-/]RE-?\d+$", "", t or "").replace("L/", "L-").rstrip("-/")
    passed = {p["key"]: p for p in json.loads((GOV / "plans.json").read_text(encoding="utf-8"))}; import mdda_plans as MP
    for k in json.loads((HERE.parent / "data" / "dehradun-mdda-names.json").read_text(encoding="utf-8"))["rows"]:
        nos = [num(x) for x in k.get("lay", [])]; same = [r for r in rows if num(r.get("mdda")) in nos and r.get("mdda")]
        own = [r for r in rows if norm(r["name"]) == norm(k["name"])]; main_ = next((r for r in own if r.get("rera")), None) or next(iter(own), None) or next((r for n in nos for r in same if num(r["mdda"]) == n), None)
        if not main_: main_ = {"id": "P-" + MP.key(k["name"])}; rows.append(main_)
        if not main_.get("rera"): main_["name"] = k["name"]; main_.pop("firm", None)
        if not main_.get("exact"): main_.update(place({}, k["name"], k["village"]))
        big = max([r.get("acres") or 0 for r in same], default=0)
        if big and not main_.get("acres"): main_["acres"] = big
        if k.get("lay"): main_["mdda"] = main_.get("mdda") or k["lay"][0]
        else: main_.setdefault("mdda", "plans")     # called an approved layout in the plan lists, number not given there
        main_["said"] = 1; main_.update({"note": k["note"]} if k.get("note") else {})
        for r in same + own:
            if r is not main_ and not r.get("rera") and r in rows: rows.remove(r)
    for r in rows:
        if MP.key(r["name"]) in passed: r["plans"] = passed[MP.key(r["name"])]["n"]
    # adverts that name a colony on the lists
    items = {x["id"]: x for x in F}
    names = collections.defaultdict(list)
    taken = {norm(a) for a in areas}
    for r in rows:
        k = norm(r["name"])
        if not r.get("firm") and not r["name"].startswith("Layout in") and len(k) > 6 and k not in taken: names[k].append(r)
    match, says = {}, collections.defaultdict(set)
    vids = {"y" + d["id"]: f"{d.get('title') or ''}\n{(d.get('description') or '')[:500]}" for d in map(json.loads, open(HERE / "cache" / "yt" / "details.jsonl", encoding="utf-8"))}
    CLAIM = {"mdda": r"mdda\W{0,3}(?:&|and|/|,|\+)?\W*(?:rera\W*)?(?:ap+roved?|pas+(?:ed)?\b|sanction|registered)|(?:ap+roved|passed) (?:by|from) mdda|एमडीडीए", "rera": r"rera\W{0,3}(?:&|and|/|,|\+)?\W*(?:mdda\W*)?(?:ap+roved?|registered|certified)|UKREP\d+"}
    for i, x in items.items():
        t = " ".join(str(x.get(k) or "") for k in ("title", "text", "society")) + " " + vids.get(i, "")
        for k, p in CLAIM.items():
            if re.search(p, t, re.I) and not re.search(rf"(?:not|non|without|no)\W+{k}", t, re.I): says[i].add(k)
        if x.get("rera") and x["src"] != "yt": says[i].add("rera")
        n, title = norm(x.get("society") or ""), f" {norm((x.get('society') or '') + ' . ' + (x.get('title') or '') + ' . ' + (x.get('text') or '')[:400])} "
        hit = [r for k, l in names.items() for r in l if (n == k or (" " in k and f" {k} " in title and not re.search(rf" (near|opposite|opp|behind|beside) {re.escape(k)} ", title)))
               and not (r.get("lat") and x.get("lat") and not x.get("wide") and H.km(r["lat"], r["lng"], x["lat"], x["lng"]) > 5)]
        if hit: match[i] = [r["id"] for r in hit]
    regs = {r["rera"]: r["id"] for r in rows if r.get("rera")}
    files = sorted((HERE / "cache" / "mb").rglob("*.gz"))
    with concurrent.futures.ProcessPoolExecutor(6) as ex:
        for page in ex.map(claims_of, files, chunksize=25):
            for i, mdda, reg in page:
                if "m" + i not in items: continue
                if mdda: says["m" + i].add("mdda")
                if reg:
                    says["m" + i].add("rera")
                    if reg in regs: match.setdefault("m" + i, []); match["m" + i] = sorted({*match["m" + i], regs[reg]})
    mid = lambda l: sorted(l)[len(l) // 2]
    for r in rows:   # no point yet: from projects in the same village, else from the adverts that name it
        if "lat" in r: continue
        near = [(z["lat"], z["lng"]) for z in rows if z.get("exact") and z.get("area") == r.get("area")] if r.get("area") else []
        near = near or [(items[i]["lat"], items[i]["lng"]) for i, m in match.items() if r["id"] in m and items[i].get("lat") and not items[i].get("wide")]
        if near: r["lat"], r["lng"] = (round(mid([n[j] for n in near]), 4) for j in (0, 1))
    for r in rows:
        r.pop("site", None); r["n"] = sum(r["id"] in m for m in match.values())
    rows.sort(key=lambda r: (-r["n"], r["name"]))
    out = {"made": datetime.date.today().isoformat(), "rows": rows, "match": match, "says": {k: "".join(sorted(z[0] for z in v)) for k, v in says.items()}}
    (WEB / "gov" / "approved.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(len(rows), "colonies;", sum("rera" in r for r in rows), "RERA", sum("mdda" in r for r in rows), "MDDA", joined, "on both;", sum("lat" in r for r in rows), "on map", sum("exact" in r for r in rows), "exact")
    print(len(match), "adverts name one;", collections.Counter(out["says"].values()), "claims by site", collections.Counter(items[k]["src"] for k in says))
    print("not placed", [r["name"] for r in rows if "lat" not in r][:20])


if __name__ == "__main__":
    if "fetch" in sys.argv: fetch()
    main()
