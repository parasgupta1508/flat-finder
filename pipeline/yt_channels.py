"""Read the newest videos of the popular Dehradun property channels: cache/yt/channels.jsonl (one line a video, resumable).

  PYTHONUTF8=1 python yt_channels.py C:/Projects/House/dealers/cache [days=120]

A channel is read when the search already found 3 property videos of it, or when it is in ALWAYS. Only the public page text is read, never the video.
"""
import collections, json, re, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import yt_dlp

ALWAYS = {"UCzgP7Tk-0JjUTmC4PUvpAlQ": "Fortune 09 Hills"}
PER, OUT = 14, Path(__file__).parent / "cache/yt/channels.jsonl"
HOME = re.compile(r"plot|land|flat|bhk|villa|house|kothi|property|home|gaj|bigha|makan|makaan|jameen|zameen|प्लॉट|प्लाट|जमीन|ज़मीन|मकान|घर|गज|बीघा|कोठी|फ्लैट|प्रॉपर्टी", re.I)
KEEP = ("id", "title", "channel", "channel_id", "channel_url", "channel_follower_count", "upload_date", "duration", "view_count", "description", "tags", "location")
QUIET = {"quiet": True, "no_warnings": True, "ignoreerrors": True, "logger": type("L", (), {k: (lambda s, m: None) for k in ("debug", "info", "warning", "error")})()}


def newest(cid):
    out = []
    for tab in ("videos", "shorts"):
        r = yt_dlp.YoutubeDL({**QUIET, "extract_flat": True, "playlistend": PER * 3 if cid in ALWAYS else PER, "extractor_args": {"youtubetab": {"approximate_date": [""]}}}).extract_info(f"https://www.youtube.com/channel/{cid}/{tab}", download=False)
        out += [(e["id"], e.get("timestamp"), cid) for e in (r or {}).get("entries") or [] if e and len(e.get("id", "")) == 11 and HOME.search(e.get("title") or "")]
    return out


def main(cache, days=120):
    cache = Path(cache); OUT.parent.mkdir(parents=True, exist_ok=True)
    seen = collections.Counter(p["channel_id"] for p in json.load(open(cache / "properties.json", encoding="utf-8")))
    ids = [c for c, n in seen.items() if n >= 3 and c.startswith("UC")] + [c for c in ALWAYS if seen[c] < 3]
    done = {json.loads(l)["id"] for f in (cache / "details.jsonl", OUT) if f.exists() for l in f.open(encoding="utf-8")}
    since = time.time() - days * 86400
    with ThreadPoolExecutor(5) as ex:
        todo = {v: c for rows in ex.map(newest, ids) for v, t, c in rows if v not in done and (not t or t > since)}
    print(len(ids), "channels", len(todo), "videos to read", flush=True)
    lock, n = threading.Lock(), collections.Counter()

    def one(v):
        r = yt_dlp.YoutubeDL({**QUIET, "skip_download": True, "ignore_no_formats_error": True}).extract_info("https://www.youtube.com/watch?v=" + v, download=False, process=False)
        with lock:
            if r and r.get("upload_date"):
                row = {k: r.get(k) for k in KEEP}
                row["channel_id"] = row["channel_id"] or todo[v]
                with OUT.open("a", encoding="utf-8") as h:
                    h.write(json.dumps(row, ensure_ascii=False) + "\n")
                n["ok"] += 1
            else:
                n["failed"] += 1
            if sum(n.values()) % 100 == 0:
                print(dict(n), flush=True)
    with ThreadPoolExecutor(5) as ex:
        list(ex.map(one, todo))
    print("finished", dict(n), flush=True)


if __name__ == "__main__":
    main(sys.argv[1], *(int(a) for a in sys.argv[2:]))
