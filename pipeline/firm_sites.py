"""Phone and project links that firms publish on their OWN websites (home page and contact page only).

  python firm_sites.py       addresses come from the directory, RERA promoters' emails and dealers' channels; writes cache/firm_sites.json
"""
import collections, html, json, re, sys, time, urllib.parse, urllib.request, urllib.robotparser
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).parent; UA = "Mozilla/5.0 (compatible; personal-research)"
MAIL = re.compile(r"(?i)^(gmail|yahoo|ymail|rediff|rediffmail|hotmail|outlook|india|live|icloud|aol)\.")
NUM = re.compile(r"(?<![\d.])(?:\+?91[\s.\-]*|0)?([6-9](?:[\s.\-()]{0,2}\d){9})(?!\d)")
nums = lambda t: [re.sub(r"\D", "", m) for m in NUM.findall(t)]
host = lambda u: urllib.parse.urlparse(u).netloc.lower().removeprefix("www.")


def get(u):
    with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=12) as r: return r.geturl(), r.read(3_000_000).decode("utf-8", "replace")


def read(site):
    o = {"site": site, "tel": [], "text": [], "email": []}
    try:
        try: rp = urllib.robotparser.RobotFileParser(); rp.parse(get(site.rstrip("/") + "/robots.txt")[1].splitlines())
        except Exception: rp = None
        if rp and not rp.can_fetch(UA, site): return {**o, "err": "robots"}
        try: base, t = get(site)
        except Exception: base, t = get(site.replace("https://www.", "https://").replace("https://", "http://"))
        pages = [t]; c = next((h for h in re.findall(r'href="([^"#]+)"', t) if re.search(r"(?i)contact", h)), None)
        if c and (not rp or rp.can_fetch(UA, urllib.parse.urljoin(base, c))) and host(urllib.parse.urljoin(base, c)) == host(base):
            try: pages.append(get(urllib.parse.urljoin(base, c))[1])
            except Exception: pass
        for p in pages:
            o["tel"] += nums(" ".join(urllib.parse.unquote(x) for x in re.findall(r'(?:tel:|wa\.me/|phone=)([^"\'&?]+)', p)))
            b = html.unescape(re.sub(r"<[^>]+>", " ", re.sub(r"(?s)<(script|style).*?</\1>", " ", p))); o["text"] += nums(b); o["email"] += re.findall(r"[\w.+-]+@[\w-]+\.[\w.]{2,}", b)
        o["title"] = html.unescape((re.search(r"(?is)<title[^>]*>(.*?)</title>", t) or [0, ""])[1]).strip()[:120]; o["dehradun"] = len(re.findall(r"(?i)dehradun|doon\b|mussoorie|rishikesh|haridwar|roorkee|narendra ?nagar", " ".join(pages))); o["url"] = base
    except Exception as e: o["err"] = f"{type(e).__name__} {str(e)[:50]}"
    for k in ("tel", "text", "email"): o[k] = [x for x, _ in collections.Counter(o[k]).most_common(5)]
    return o


if __name__ == "__main__":
    t0 = time.time(); S = {}
    for d in json.loads((HERE / "cache/directory.json").read_text(encoding="utf-8")):
        if d["web"]: S[d["web"].rstrip("/")] = d["name"]
    for r in json.loads((HERE / "cache/rera_projects.json").read_text(encoding="utf-8")):
        h = (r.get("email") or "@").split("@")[1]
        if h and not MAIL.match(h): S.setdefault("https://www." + h, r["firm"])
    ch = Path("C:/Projects/House/dealers/cache/channels.json")
    for n, c in json.loads(ch.read_text(encoding="utf-8")).items():
        for l in c.get("links", []):
            if "/" not in l and not re.search(r"news|ujaala|bit\.ly", l): S.setdefault("https://" + l, n)
    S |= json.loads((HERE.parent / "data/firm-sites.json").read_text(encoding="utf-8"))   # found by searching the web; a name here must match the dealer's or builder's
    F = HERE / "cache/firm_sites.json"; old = {r["site"]: r for r in json.loads(F.read_text(encoding="utf-8"))} if F.exists() and "fetch" not in sys.argv else {}
    with ThreadPoolExecutor(12) as ex: R = list(ex.map(lambda s: old.get(s) or read(s), S))
    for r in R: r["name"] = S[r["site"]]
    (HERE / "cache/firm_sites.json").write_text(json.dumps(R, ensure_ascii=False, indent=1), encoding="utf-8")
    print(len(R), "sites,", sum(bool(r["tel"] or r["text"]) for r in R), "with a phone", round(time.time() - t0), "s")
