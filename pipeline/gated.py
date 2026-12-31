"""Which Magicbricks adverts tick "gated community". Reads the saved pages, writes cache/gated.json {advert id: 1 or 0}.

  PYTHONUTF8=1 python gated.py     # after the Magicbricks pages are saved, before societies.py
"""
import collections, gzip, json, pathlib, re
from concurrent.futures import ProcessPoolExecutor
from mb_listings import cards
HERE = pathlib.Path(__file__).resolve().parent


def read(f):
    try: t = gzip.open(f, "rt", encoding="utf-8", errors="replace").read()
    except OSError: return {}
    return {"m" + str(o["id"]): int(str(o.get("gateComm") or "").upper() == "Y") for o in cards(t).values() if "gateComm" in o} if '"gateComm"' in t else {}


def main():
    out = {}
    with ProcessPoolExecutor(6) as ex:
        for d in ex.map(read, sorted((HERE / "cache/mb").rglob("*.gz")), chunksize=25):
            for k, v in d.items(): out[k] = max(v, out.get(k, 0))
    (HERE / "cache/gated.json").write_text(json.dumps(out), encoding="utf-8"); print(len(out), "adverts,", sum(out.values()), "say gated")


if __name__ == "__main__": main()
