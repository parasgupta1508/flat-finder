"""Single homes and plots (not projects) from Magicbricks search pages.

usage: python mb_listings.py <city>   # reads cache/hp_urls.json (search pages from the public sitemaps)
Writes cache/listings_<city>.json, which holds seller names and stays on this computer (cache/ is not committed).
Stops early once new pages stop bringing new listings.
"""
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor

import mb_crawl

ROOT = mb_crawl.ROOT
_DEC = json.JSONDecoder()
AREA = re.compile(r"dehradun|doiwala|rishikesh|mussoorie|selaqui|herbertpur|raiwala|sahaspur", re.I)
NOT_AREA = re.compile(r"lucknow|jaipur|jodhpur|ghaziabad|saharanpur|delhi|-near-", re.I)
FIRST = ["independent-house-for-sale", "villa-for-sale", "builder-floor-for-sale", "agricultural-land-for-sale",
         "independent-house-for-rent", "gated-community-plots-for-sale", "villa-for-rent", "builder-floor-for-rent", "farm-house-for-sale", "commercial-land-for-sale",
         "2-bhk-independent-house-for-sale", "3-bhk-independent-house-for-sale", "4-bhk-independent-house-for-sale", "5-bhk-independent-house-for-sale", "corner-plots-land-for-sale", "mdda-plots", "east-facing-plots-land-for-sale", "residential-plots-land-for-sale"]


def cards(html):
    out = {}
    for m in re.finditer(r'"ltcoordGeo"', html):
        j = m.start()
        for _ in range(12):
            j = html.rfind("{", 0, j)
            if j < 0:
                break
            try:
                obj, _ = _DEC.raw_decode(html[j:])
            except ValueError:
                continue
            if "ltcoordGeo" in obj and obj.get("id"):
                out[obj["id"]] = obj
            if "ltcoordGeo" in obj:
                break
    return out


def slim(o):
    g = [float(x) for x in str(o.get("ltcoordGeo") or "").split(",") if x.strip()]
    return {"id": o["id"], "type": o.get("propTypeD"), "deal": o.get("transType"), "bhk": o.get("bedroomD"), "price": o.get("price"),
            "covered": o.get("coveredArea") or o.get("ca"), "covered_unit": o.get("covAreaUnitDesc") or o.get("coverAreaUnitD"), "sqft": o.get("caSqFt"), "plot": o.get("landArea") or o.get("la"),
            "plot_unit": o.get("landAreaUnitD") or o.get("laUnitD"), "psf": o.get("sqFtPrice"), "lat": g[0] if len(g) == 2 else None, "lng": g[1] if len(g) == 2 else None,
            "society_id": o.get("psmid"), "society": o.get("prjname"), "locality": o.get("lmtDName"), "city": o.get("ctName"), "facing": o.get("facingD"), "road_m": o.get("rdWidth"), "own": o.get("OwnershipTypeD"), "furnished": o.get("furnishedD"),
            "status": o.get("possStatusD"), "age": o.get("acD"), "posted": (o.get("postDateT") or "")[:10], "seller_type": o.get("userType"), "seller": o.get("oname"), "company": o.get("caCompNameD"), "seller_id": o.get("oid"),
            "title": o.get("propertyTitle"), "url": "https://www.magicbricks.com/propertyDetails/" + str(o.get("url") or "")}


if __name__ == "__main__":
    city = sys.argv[1]
    urls = [u for u in json.load(open(ROOT / "cache" / "hp_urls.json")) if AREA.search(u) and not NOT_AREA.search(u)]
    kind = lambda u: re.sub(r"-in-.*", "", u.rsplit("/", 1)[1])
    urls = [u for u in urls if kind(u) in FIRST]
    urls.sort(key=lambda u: ("-price-" in u, FIRST.index(kind(u))))
    print(len(urls), "pages", flush=True)
    found, quiet, raw1, empty = {}, 0, None, {}
    with ThreadPoolExecutor(3) as ex:
        for start in range(0, len(urls), 30):
            before = len(found)
            batch = [u for u in urls[start:start + 30] if empty.get(kind(u), 0) < 12]
            for u, html in zip(batch, ex.map(mb_crawl.fetch, batch)):
                empty[kind(u)] = 0 if cards(html or "") else empty.get(kind(u), 0) + 1
                for k, o in cards(html or "").items():
                    if AREA.search(o.get("ctName") or "") and k not in found:
                        if raw1 is None and "Plot" in (o.get("propTypeD") or ""):
                            raw1 = o
                            (ROOT / "cache" / "plot_sample.json").write_text(json.dumps(o), encoding="utf-8")
                        found[k] = slim(o)
            new = len(found) - before
            (ROOT / "cache" / f"listings_{city}.json").write_text(json.dumps(list(found.values())), encoding="utf-8")
            print(f"{start + 30}/{len(urls)} pages, {len(found)} listings, {new} new", flush=True)
            quiet = quiet + 1 if new < 5 and batch else 0
            if quiet >= 5:
                print("no more new listings")
                break
    print("kinds with no listings:", [k for k, v in empty.items() if v >= 12])
