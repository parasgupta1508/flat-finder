"""Property firms in Grotal's open Dehradun directory (https://www.grotal.com/Dehradun/Property-Dealers-C78/), which prints phone numbers in its lists. Its entries can be years old, so they are marked as such.

  python grotal.py      writes cache/grotal.json
"""
import html, json, re, time, urllib.request
from pathlib import Path

HERE = Path(__file__).parent; BASE = "https://www.grotal.com/Dehradun/"
CATS = ["Property-Dealers", "Builders", "Real-Estate-Agents", "Real-Estate-Developers", "Property-Consultants", "Residential-Projects", "Residential-Plots", "Commercial-Property-Agents", "Commercial-Properties", "Residential-Property-Agents", "Commercial-Estate-Agents", "Residential-Properties"]


def get(u):
    with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (compatible; personal-research)"}), timeout=20) as r: return r.read().decode("utf-8", "replace")


def parse(t):
    strip = lambda s: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip(); out = []
    for c in t.split('<div class="result-row">')[1:]:
        n = re.search(r'<div title="([^"]+)" class="cursor"', c); p = re.search(r'id="divPhone\d+"[^>]*>(.*?)</div>', c, re.S); a = re.search(r'<div class="address[^"]*">(.*?)</div>', c, re.S)
        if n and p: out.append({"name": html.unescape(n[1]).strip(), "address": strip(a[1]) if a else "", "phones": list(dict.fromkeys(re.findall(r"(?<!\d)0?([6-9]\d{9})(?!\d)", strip(p[1])))), "raw": strip(p[1])})
    return out


if __name__ == "__main__":
    D = {}
    for c in CATS:
        for page in range(1, 6):
            u = BASE + c + ("-C78/" if page == 1 else f"-0Z78P{page}/")
            try: t = get(u)
            except Exception as e: print(c, page, type(e).__name__, str(e)[:50]); break
            rows = parse(t); new = [r for r in rows if (r["name"], r["raw"]) not in D]
            for r in new: D[r["name"], r["raw"]] = {**r, "cat": c}
            time.sleep(1)
            if not rows or f"P{page + 1}/" not in t: break
        print(c, page, len(D), flush=True)
    (HERE / "cache/grotal.json").write_text(json.dumps(list(D.values()), ensure_ascii=False, indent=1), encoding="utf-8")
