"""Finds firms' own websites by trying their name as an address (rathoreproperty.com, .in).

  python guess_sites.py C:/Projects/House/dealers     writes cache/guess_sites.json

A site counts only if its title or address carries the firm's name AND its pages speak of Dehradun at least three times.
"""
import json, re, socket, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import firm_sites as fs

HERE = Path(__file__).parent
STOP = {"pvt", "ltd", "limited", "private", "llp", "p", "the", "and", "m", "s", "mr", "mrs", "company", "co"}


def names(n):
    w = [x for x in re.sub(r"[^a-z0-9 ]", " ", n.lower().replace("&", " and ")).split() if x not in STOP]
    w2 = [x for x in w if x not in ("dehradun", "uttarakhand")]; j, k = "".join(w), "".join(w2)
    return [x for x in dict.fromkeys([j, k, k + "dehradun"]) if 7 <= len(x) <= 45 and len(w2) >= 2]


def alive(h):
    try: socket.getaddrinfo(h, 443); return h
    except (OSError, UnicodeError): return None


if __name__ == "__main__":
    t0 = time.time(); socket.setdefaulttimeout(8); book = json.loads((Path(sys.argv[1]) / "contacts.json").read_text(encoding="utf-8")); C = {}
    for f in book["firms"]:
        if not f.get("phones"):
            for n in names(f["name"]):
                for t in (".com", ".in"): C.setdefault(n + t, f["name"])
    with ThreadPoolExecutor(64) as ex: up = [h for h in ex.map(alive, C) if h]
    print(len(C), "addresses tried,", len(up), "exist", round(time.time() - t0), "s", flush=True)
    F = HERE / "cache/guess_sites.json"; old = {r["site"]: r for r in json.loads(F.read_text(encoding="utf-8"))} if F.exists() else {}
    with ThreadPoolExecutor(32) as ex: R = list(ex.map(lambda h: old.get("https://" + h) or fs.read("https://" + h), up))
    for r in R: r["name"] = C[r["site"][8:]]
    now = {r["site"] for r in R}; R += [r for r in old.values() if r["site"] not in now]   # a firm whose number came from here has a phone now, so it is not asked again: keep what we found
    F.write_text(json.dumps(R, ensure_ascii=False, indent=1), encoding="utf-8")
    ok = [r for r in R if "err" not in r and r["dehradun"] >= 3]
    print(len(ok), "speak of Dehradun,", sum(bool(r["tel"] or r["text"]) for r in ok), "with phone", round(time.time() - t0), "s")
    for r in ok: print(r["name"], "|", r["site"][8:], "|", r["dehradun"], "|", r["tel"][:3], r["text"][:3], "|", r["title"][:60])
