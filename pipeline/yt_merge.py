"""Join the videos found by search with the newest videos of the popular channels, as rows build_homes.py reads.

  PYTHONUTF8=1 uv run python yt_merge.py C:/Projects/House/dealers

Reads  <dealers>/cache/details.jsonl (search) and cache/yt/channels.jsonl (yt_channels.py). Changes neither.
Writes cache/yt/details.jsonl (every video once) and cache/yt/properties.json.
Videos count for 45 days; those of a popular channel for 120, because it posts less often than it sells.
"""
import collections, datetime, json, os, pathlib, sys
OUT = pathlib.Path(__file__).resolve().parent / "cache" / "yt"


def main(dealers):
    dealers = pathlib.Path(dealers).resolve()
    read = lambda p: [json.loads(l) for l in p.read_text(encoding="utf-8").splitlines() if l.strip()]
    popular, found = [r for r in read(OUT / "channels.jsonl") if r.get("title")], {v["id"]: v for v in json.loads((dealers / "cache" / "found.json").read_text(encoding="utf-8"))}
    searched, rows = read(dealers / "cache" / "details.jsonl"), {}
    seen = collections.Counter(r.get("channel_id") for r in searched)
    ids = {r["channel_id"] for r in popular if r.get("channel_id")} | {c for c, n in seen.items() if c and n >= 3}  # as in yt_channels.py
    for r in searched + popular:
        f = found.get(r["id"], {})
        r["channel"] = r.get("channel") or f.get("channel") or "Unknown channel"
        r["channel_id"] = r.get("channel_id") or f.get("channel_id") or "name:" + r["channel"]
        r["description"] = r.get("description") or ""
        if r.get("upload_date"): rows[r["id"]] = r
    os.chdir(dealers); sys.path.insert(0, str(dealers))
    from extract import record
    cut = lambda d: (datetime.date.today() - datetime.timedelta(days=d)).strftime("%Y%m%d")
    old, older = cut(45), cut(120)
    P = [p for p in map(record, (r for r in rows.values() if r["upload_date"] >= (older if r["channel_id"] in ids else old))) if p]
    (OUT / "details.jsonl").write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows.values()), encoding="utf-8")
    (OUT / "properties.json").write_text(json.dumps(P, ensure_ascii=False, indent=0), encoding="utf-8")
    n = collections.Counter(p["channel"] for p in P)
    print(len(rows), "videos,", len(P), "properties,", len(n), "channels; Fortune:", {k: v for k, v in n.items() if "fortune" in k.lower()}, n.most_common(6))


if __name__ == "__main__":
    main(sys.argv[1])
