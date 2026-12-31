"""Listing pages for the towns next to Dehradun: Haridwar, Rishikesh, Mussoorie, Narendra Nagar.

  python outer_crawl.py squareyards | realestateindia | magicbricks

Kept apart from the Dehradun pages (cache/outer_*). Same rules as portal_crawl.py: open pages only, with a pause, and a refusal stops the site.
"""
import json, re, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import portal_crawl as P

HERE = Path(__file__).parent; TOWNS = ("haridwar", "rishikesh", "mussoorie", "narendra-nagar", "roorkee")


def squareyards():
    def walk(a):
        kind, town = a; seen = set()
        for n in range(1, 16):
            u = f"https://www.squareyards.com/sale/{kind}-for-sale-in-{town}" + (f"?page={n}" if n > 1 else ""); s = P.get("outer_squareyards", u, 1.5)
            ids = set(re.findall(r'<article class="listing-card[^>]*propertyid="(\d+)"', s))
            if not ids - seen: break
            seen |= ids
        return town, kind, len(seen)
    with ThreadPoolExecutor(3) as ex:
        for r in ex.map(walk, [(k, t) for t in TOWNS for k in ("plots", "independent-houses", "villas", "builder-floors", "apartments")]): print(*r, flush=True)


def realestateindia():
    for town in ("haridwar", "rishikesh", "mussoorie", "narendra-nagar", "roorkee", "tehri-garhwal"):
        base = f"https://www.realestateindia.com/{town}-property/"; todo, seen, ids = [base], [], set()
        ok = re.compile(r'href="(https://www\.realestateindia\.com/' + town + r'-property/[a-z0-9-]*for-sale[a-z0-9-]*(?:\.htm)?)"')
        while todo and len(seen) < 70 and not P.REFUSED.is_set():
            u = todo.pop(0); seen.append(u); s = P.get("outer_realestateindia", u, 2.5)
            ids |= set(re.findall(r'property-detail/[^"]+?-(\d+)\.htm', s)); todo += [q for q in dict.fromkeys(ok.findall(s)) if q not in seen and q not in todo]
        for kind in ("builders-developers", "agents-brokers"):
            if not P.REFUSED.is_set() and ids: P.get("outer_directory", f"https://www.realestateindia.com/{kind}-in-{town}.htm", 2.5)
        print(town, len(seen), "pages", len(ids), "listings", len(todo), "left", flush=True)


def magicbricks():
    import mb_crawl, mb_listings as M
    want = re.compile(r"(?i)-in-[a-z0-9-]*(haridwar|narendra-?nagar|roorkee|tapovan|rishikesh)"); urls = [u for u in json.loads((HERE / "cache/hp_urls.json").read_text(encoding="utf-8")) if want.search(u)]
    found = {}
    with ThreadPoolExecutor(3) as ex:
        for h in ex.map(mb_crawl.fetch, urls):
            for k, o in M.cards(h or "").items(): found.setdefault(k, M.slim(o))
    keep = [x for x in found.values() if re.search(r"(?i)haridwar|narendra|roorkee|tehri|rishikesh|pauri", x["city"] or "")]
    (HERE / "cache/listings_outer.json").write_text(json.dumps(keep), encoding="utf-8")
    import collections; print(len(urls), "pages", len(found), "cards", len(keep), "kept", collections.Counter(x["city"] for x in found.values()).most_common(8))


if __name__ == "__main__": {"squareyards": squareyards, "realestateindia": realestateindia, "magicbricks": magicbricks}[sys.argv[1]]()
