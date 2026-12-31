"""Save listing pages from property sites other than Magicbricks.

  python portal_crawl.py squareyards | realestateindia

Only pages that robots.txt leaves open, a few at a time with a pause, each kept in
cache/<site>/ so a second run reads the disk. A refusal (403, 406, 429) stops the site:
we do not work around it. 99acres, Housing.com and Makaan refuse automated reading, so
they are not here.
"""
import gzip, hashlib, re, sys, threading, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).parent
UA = "Mozilla/5.0 (compatible; personal-research)"
REFUSED = threading.Event()


def get(site, url, pause=0.8):
    f = HERE / "cache" / site / (hashlib.sha1(url.encode()).hexdigest() + ".html.gz")
    if f.exists():
        return gzip.decompress(f.read_bytes()).decode("utf-8", "replace")
    if REFUSED.is_set():
        return ""
    time.sleep(pause)
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=25) as r:
            body = r.read()
    except urllib.error.HTTPError as e:
        if e.code in (403, 406, 429):
            REFUSED.set()
            print("refused", e.code, url, flush=True)
        return ""
    except Exception as e:
        print("failed", type(e).__name__, url, flush=True)
        return ""
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_bytes(gzip.compress(f"<!--url:{url}-->\n".encode() + body))
    return body.decode("utf-8", "replace")


def squareyards():
    base = "https://www.squareyards.com/sale/"
    kinds = ["plots-for-sale-in-dehradun", "independent-houses-for-sale-in-dehradun", "villas-for-sale-in-dehradun",
             "builder-floors-for-sale-in-dehradun", "apartments-for-sale-in-dehradun"]

    def walk(kind):
        seen, pages = set(), 0
        for n in range(1, 61):
            s = get("squareyards", base + kind + (f"?page={n}" if n > 1 else ""))
            ids = set(re.findall(r'<article class="listing-card[^>]*propertyid="(\d+)"', s))
            if not ids - seen:            # past the last page the site repeats itself
                break
            seen |= ids
            pages += 1
        print(kind, pages, "pages", len(seen), "listings", flush=True)

    with ThreadPoolExecutor(3) as ex:
        list(ex.map(walk, kinds))


def realestateindia():
    """One page holds about 55 listings and the rest load by script, so we read the
    site's own price and locality pages, which are plain links."""
    base = "https://www.realestateindia.com/dehradun/"
    todo = ["property-for-sale", "residential-land-for-sale"]
    seen, ids = set(), set()
    ok = re.compile(r'href="https://www\.realestateindia\.com/dehradun/([a-z0-9-]*(?:for-sale)[a-z0-9-]*)"')
    while todo and len(seen) < 220 and not REFUSED.is_set():
        batch, todo = todo[:3], todo[3:]
        seen |= set(batch)
        with ThreadPoolExecutor(3) as ex:
            for s in ex.map(lambda p: get("realestateindia", base + p), batch):
                ids |= set(re.findall(r'property-detail/[^"]+?-(\d+)\.htm', s))
                todo += [p for p in dict.fromkeys(ok.findall(s)) if p not in seen and p not in todo]
    print(len(seen), "pages", len(ids), "listings,", len(todo), "pages left", flush=True)


if __name__ == "__main__":
    {"squareyards": squareyards, "realestateindia": realestateindia}[sys.argv[1]]()
