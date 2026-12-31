"""Save the public directory pages of agents and builders for Dehradun, Haridwar, Rishikesh, Roorkee and Tehri Garhwal on RealEstateIndia (robots.txt allows them).

  python directory_crawl.py        about 210 pages, kept in cache/directory/, a second run reads the disk

Their phone numbers sit behind an enquiry form; we do not send enquiries or go round it. Many entries give their own website, which directory_sites.py reads.
"""
import html, json, re, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from portal_crawl import get, REFUSED

HERE = Path(__file__).parent
B = "https://www.realestateindia.com/"
clean = lambda s: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def cards(page):
    for c in page.split('class="agent_item')[1:]:
        u = re.search(r'data-url="([^"]+)"', c); n = re.search(r"<h2>(.*?)</h2>", c, re.S)
        if not u or not n: continue
        cnt = re.findall(r"<span>(\d+)</span>\s*Propert\w+ for (Sale|Rent)", c); web = re.search(r"window\.open\('(https?://[^']+)'", c)
        yield {"id": re.search(r"-(\d+)/?$", u[1])[1], "name": clean(n[1]), "url": u[1], "place": clean((re.search(r'class="location-dc">(.*?)</div>', c, re.S) or [0, ""])[1]), "sale": sum(int(k) for k, t in cnt if t == "Sale"), "rent": sum(int(k) for k, t in cnt if t == "Rent"), "web": web and web[1], "about": clean((re.search(r'class="cssc-about">(.*?)</div>', c, re.S) or [0, ""])[1])[:300]}


if __name__ == "__main__":
    out = {}
    for kind, slug, box in [(k, f"{s}-in-{town}.htm", "directory" if town == "dehradun" else "outer_directory") for town in ("dehradun", "haridwar", "rishikesh", "roorkee", "tehri-garhwal") for k, s in (("builder", "builders-developers"), ("agent", "agents-brokers"))]:
        first = get(box, B + slug); total = int(re.search(r"\((\d+) results\)", clean(first))[1]); pages = -(-total // max(1, len(list(cards(first)))))
        with ThreadPoolExecutor(4) as ex: texts = [first, *ex.map(lambda k: get(box, f"{B}{slug}?page={k}", 0.6), range(2, pages + 1))]
        for t in texts:
            for c in cards(t): out.setdefault(c["id"], {**c, "kind": kind})
        print(slug, total, "listed", pages, "pages, kept", sum(x["kind"] == kind for x in out.values()), "refused" if REFUSED.is_set() else "", flush=True)
    (HERE / "cache/directory.json").write_text(json.dumps(list(out.values()), ensure_ascii=False), encoding="utf-8")
    print(len(out), "firms,", sum(bool(x["web"]) for x in out.values()), "with a website,", sum(x["sale"] + x["rent"] > 0 for x in out.values()), "with properties")
