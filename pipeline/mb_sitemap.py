"""Find a city's projects through Magicbricks' public sitemaps, for cities with no "-nprid" list page.

usage: python mb_sitemap.py <city>   # -> out/<city>/mb_index.json, then run mb_crawl.py projects <city>
"""
import gzip
import json
import pathlib
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).parent
INDEX = "https://www.magicbricks.com/sitemap_index.xml"
UA = "Mozilla/5.0 (compatible; flat-finder)"
WANT = re.compile(r"/(pdp_(otherCities|amenities|brochure|floor-plan|location|photo-videos|reviews)|prellaProjects)", re.I)
SECTIONS = ("photo-videos", "floor-plan", "amenities", "brochure", "location", "reviews")


def get(url):
    raw = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60).read()
    return (gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw).decode("utf-8", "ignore")


def project_id(url):
    """'...-pdpid-4d4235303938333131' -> '5098311' (hex of 'MB' + the project id)."""
    m = re.search(r"-pdpid-([0-9a-f]+)$", url)
    text = bytes.fromhex(m.group(1)).decode("ascii", "ignore") if m else ""
    return text[2:] if text.startswith("MB") else None


def pick_projects(urls, slug):
    """One main page per project; section pages (photos, reviews...) stand in when the main page is not listed."""
    pages = {}
    for u in urls:
        pid = project_id(u)
        if pid and f"-{slug}-" in u.lower():
            pages.setdefault(pid, set()).add(u)
    out = []
    for pid, us in sorted(pages.items()):
        main = [u for u in us if not any(f"-{s}-" in u for s in SECTIONS)]
        url = min(main, key=len) if main else min(us, key=len)
        if not main:
            for s in SECTIONS:
                url = url.replace(f"-{s}-", "-", 1)
        out.append({"mb_id": pid, "url": url})
    return out


if __name__ == "__main__":
    city = sys.argv[1]
    slug = json.loads((ROOT.parent / "data" / "cities.json").read_text(encoding="utf-8"))[city]["magicbricks"]
    maps = [u for u in re.findall(r"<loc>\s*([^<\s]+)", get(INDEX)) if WANT.search(u)]
    with ThreadPoolExecutor(4) as ex:
        urls = [u for body in ex.map(get, maps) for u in re.findall(r"<loc>\s*([^<\s]+)", body)]
    found = pick_projects(urls, slug)
    out = ROOT / "out" / city
    out.mkdir(parents=True, exist_ok=True)
    (out / "mb_index.json").write_text(json.dumps(found, indent=0))
    print(len(maps), "sitemaps,", len(found), "projects")
