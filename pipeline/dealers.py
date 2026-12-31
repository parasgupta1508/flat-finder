"""Who sells where: dealers for the finder. Two outputs, on purpose:

  web/public/data/dealers.json      public: channel names, the areas they advertise in, links
  <dealers folder>/contacts.json    PRIVATE: phone numbers, office addresses, registered agents. Never put it in the repo or on the site.

usage: python dealers.py C:/Projects/House/dealers [fetch]      after build_finder.py. `fetch` reads the RERA agent list again
Phone rules: "main" is a number a channel gives in two or more videos (or in its only one). A number seen once may be the owner's, so it stays with its own video.
"""
import collections, datetime, html, json, pathlib, re, subprocess, sys

HERE = pathlib.Path(__file__).parent; WEB = HERE.parent / "web/public/data"; RERA = HERE / "cache/gov/rera/agents.html"
PRIVATE = pathlib.Path(sys.argv[1])
rd = lambda p: json.loads(pathlib.Path(p).read_text(encoding="utf-8"))
if "fetch" in sys.argv: subprocess.run(["curl", "-s", "-m", "60", "https://uttarakhandrera.uk.gov.in/viewRegisteredAgents", "-o", str(RERA)], check=True)
fin, grid = rd(WEB / "dehradun-finder.json"), rd(WEB / "gov/grid.json")
P = rd(HERE / "cache/yt/properties.json"); D = {}
for l in open(HERE / "cache/yt/details.jsonl", encoding="utf-8"): d = json.loads(l); D[d["id"]] = d
norm = lambda s: re.sub(r"[^a-z]+", " ", s.lower()).strip()
SKIP = {"dehradun", "rishikesh", "mussoorie"}
SPOTS = {norm(n): (n, la, ln) for n, la, ln in grid["names"] if norm(n) not in SKIP and len(n) > 4}
osm = rd(HERE / "cache/osm/names.json"); osm = osm if isinstance(osm, list) else osm["elements"]
for e in osm:
    k, c = norm(e["tags"].get("name", "")), e.get("center", e)
    if len(k) > 5 and k not in SPOTS and k not in SKIP and e["tags"].get("place") in ("neighbourhood", "suburb", "quarter", "village", "hamlet") and "lat" in c: SPOTS[k] = (e["tags"]["name"], round(c["lat"], 4), round(c["lon"], 4))
SPOTS |= {k: (n, la, ln) for k, n, la, ln in [("nehru colony", "Nehru Colony", 30.3003, 78.0548), ("shimla bypass", "Shimla Bypass Road", 30.3, 77.965), ("shimla by pass", "Shimla Bypass Road", 30.3, 77.965), ("canal road", "Canal Road", 30.358, 78.075), ("arcedia grant", "Arcadia Grant", 30.3086, 77.9565), ("dalanwala", "Dalanwala", 30.325, 78.053), ("pacific golf estate", "Pacific Golf Estate", 30.3821, 78.1086), ("isbt", "ISBT", 30.2878, 77.998), ("rajpur road", "Rajpur Road", 30.349, 78.062), ("rajpur rd", "Rajpur Road", 30.349, 78.062), ("clock tower", "Clock Tower", 30.3244, 78.0418), ("chakrata road", "Chakrata Road", 30.334, 78.013), ("gms road", "GMS Road", 30.319, 78.004), ("haridwar road", "Haridwar Road", 30.299, 78.058), ("saharanpur road", "Saharanpur Road", 30.303, 78.017), ("ballupur", "Ballupur", 30.3335, 78.0125), ("vikas nagar", "Vikasnagar", 30.4685, 77.774), ("vikasnagar", "Vikasnagar", 30.4685, 77.774), ("sahastradhara road", "Sahastradhara Road", 30.352, 78.088), ("rishikesh", "Rishikesh", 30.103, 78.294), ("mussoorie", "Mussoorie", 30.4598, 78.0664)]}
NAMES = sorted(SPOTS, key=len, reverse=True)
def place(t):
    t = f" {norm(t)} "
    return next((SPOTS[k] for k in NAMES if f" {k} " in t), None)

SOUTH = sorted(((norm(n), p["name"], *p["at"]) for p in rd(HERE.parent / "data/outer-places.json")["places"] if p["town"] in ("Haridwar", "Roorkee") for n in [p["name"], *p["also"]]), key=lambda x: -len(x[0]))
def office(ad):
    """An address in Haridwar district is never put on a Dehradun colony of the same name."""
    return next(((n, a, b) for k, n, a, b in SOUTH if f" {k} " in f" {norm(ad)} "), None) if re.search(r"(?i)haridwar|hardwar|roorkee", re.sub(r"(?i)(haridwar|hardwar)[ -]*(road|rd|bypass|by ?pass)", "", ad)) else place(ad)

# a RERA number ("UKREP09250000813") can look like a phone number: never offer one to call
regs = "|".join(re.findall(r"UK ?RE[PA][\s:/-]*\d[\d -]{6,}", " ".join(d.get("description", "") + " " + d.get("title", "") for d in D.values()), re.I) + [r["rera"] for r in rd(WEB / "gov/approved.json")["rows"] if r.get("rera")]); regs = re.sub(r"[^\d|]", "", regs)
bad = {x for p in P for x in p["phones"] if x in regs}; print("not phones but RERA numbers:", len(bad))
for p in P: p["phones"] = [x for x in p["phones"] if x not in bad]
by = collections.defaultdict(list)
for p in P: by[p["channel"]].append(p)
areas = collections.defaultdict(collections.Counter); kinds = collections.defaultdict(collections.Counter); n = collections.Counter()
for h in fin["items"]:
    if h["src"] == "yt" and h.get("dealer"): a = (h.get("area") or "").split(", ")[0]; n[h["dealer"]] += 1; kinds[h["dealer"]][h["kind"]] += 1; areas[h["dealer"]].update([a] if a else [])
OFF = re.compile(r"(?i)(?:office|address|ऑफिस|कार्यालय)[^\n:]{0,20}[:\-–]\s*([^\n]{12,170})")
pub, phones, video, offices = [], {}, {}, []
for ch, g in by.items():
    if not n[ch]: continue
    use = collections.Counter(x for p in g for x in p["phones"]); main = [x for x, k in use.most_common() if k >= 2 or len(g) == 1][:2]
    if main: phones[ch] = main
    for p in g:
        if p["phones"]: video["y" + p["id"]] = p["phones"][0]
    pub.append({"name": ch, "url": f"https://www.youtube.com/channel/{g[0]['channel_id']}", "n": n[ch], "areas": areas[ch].most_common(6), "kinds": kinds[ch].most_common(3), "date": max(p["date"] for p in g)})
    seen = [m.strip(" ,.") for p in g for m in OFF.findall(D.get(p["id"], {}).get("description", ""))]; seen = [re.sub(r"\S*\d{7,}\S*", "", x).strip(" ,.-") for x in seen if place(x)]
    if seen: a = max(collections.Counter(seen).items(), key=lambda x: (x[1], len(x[0])))[0]; s = place(a); offices.append({"name": ch, "kind": "yt", "address": a, "near": s[0], "lat": s[1], "lng": s[2], "phone": (main or [None])[0]})
pub.sort(key=lambda x: -x["n"])
t = RERA.read_text(encoding="utf-8", errors="replace"); clean = lambda s: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip(" ,"); seen = set(); lost = 0
for b in re.split(r'class="row defalter_result_list"', t)[1:]:
    nm = clean(re.search(r"Agent:\s*</span>(.*?)</h1>", b, re.S)[1]); ad = clean(re.search(r"<p>(.*?)</p>", b, re.S)[1]); reg = re.search(r"Reg No\. :\s*([\w/-]+)", b); td = [clean(x) for x in re.findall(r"<td\s*>(.*?)</td>", b, re.S)]
    if not re.search(r"(?i)dehradun|rishikesh|vikas ?nagar|mussoorie|doiwala|haridwar|hardwar|roorkee|narendra ?nagar", ad) or (len(td) > 3 and td[3]): continue
    parts = []; [parts.append(x.strip()) for x in ad.split(",") if x.strip() and x.strip().lower() not in [y.lower() for y in parts]]; ad = ", ".join(parts); s = office(ad); y = re.search(r"(20\d\d)$", td[0]) if td else None; ph = re.sub(r"\D", "", td[2])[-10:] if len(td) > 2 else ""
    if (nm.lower(), ph) in seen: continue
    seen.add((nm.lower(), ph)); lost += not s
    offices.append({"name": nm.title() if nm.isupper() or nm.islower() else nm, "kind": "rera", "firm": bool(len(td) > 1 and td[1].lower() != "individual"), "address": ad, "reg": reg and reg[1], "year": int(y[1]) if y else None, "phone": ph if re.fullmatch(r"[6-9]\d{9}", ph) else None, **({"near": s[0], "lat": s[1], "lng": s[2]} if s else {})})
made = datetime.date.today().isoformat()
out = json.dumps({"made": made, "rows": pub}, ensure_ascii=False, separators=(",", ":"))
if re.search(r"(?<!\d)[6-9]\d{4}[ -]?\d{5}(?!\d)", re.sub(r"channel/[\w-]+", "", out)): sys.exit("phone-like number in the public file")
(WEB / "dealers.json").write_text(out, encoding="utf-8")
(PRIVATE / "contacts.json").write_text(json.dumps({"kind": "dpf-contacts", "made": made, "phones": phones, "video": video, "offices": offices}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(len(pub), "channels,", len(phones), "with a main number,", len(video), "videos with a number |", collections.Counter(o["kind"] for o in offices), "agents without a place", lost, "| with phone", sum(bool(o["phone"]) for o in offices), "| registered since 2022:", sum((o.get("year") or 0) >= 2022 for o in offices))
print(collections.Counter(o.get("near") for o in offices).most_common(12))
