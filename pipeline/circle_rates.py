"""Government circle rates (minimum value for stamp duty) for Dehradun district, from the registration department PDFs.

usage: PYTHONUTF8=1 uv run --with pymupdf python circle_rates.py  ->  web/public/data/gov/circle-rates.json
The PDFs use the old Kruti Dev font, whose letters are Latin codes. `uni` turns them into real Hindi.
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).parent
SRC = ROOT / "cache" / "gov" / "circle"
OUT = ROOT.parent / "web" / "public" / "data" / "gov" / "circle-rates.json"
# longest codes first
KD = [("vks‚", "ऑ"), ("vkW", "ऑ"), ("vkS", "औ"), ("vks", "ओ"), ("vk", "आ"), ("v", "अ"), ("bZ", "ई"), ("b", "इ"), ("m", "उ"), ("Å", "ऊ"), (",s", "ऐ"), (",", "ए"), ("_", "ऋ"), ("kW", "ॉ"), ("‚", "ॉ"),
      ("Dr", "क्त"), ("d", "क"), ("D", "क्"), ("[k", "ख"), ("[", "ख्"), ("x", "ग"), ("X", "ग्"), ("?k", "घ"), ("?", "घ्"), ("³", "ङ"), ("p", "च"), ("P", "च्"), ("N", "छ"), ("t", "ज"), ("T", "ज्"), (">", "झ"), ("÷", "झ्"), ("¥", "ञ"),
      ("V~V", "ट्ट"), ("ê", "ट्ट"), ("ë", "ट्ठ"), ("V", "ट"), ("B", "ठ"), ("M", "ड"), ("<", "ढ"), (".k", "ण"), (".", "ण्"), ("r", "त"), ("R", "त्"), ("Fk", "थ"), ("F", "थ्"), (")", "द्ध"), ("|", "द्य"), ("n", "द"), ("/k", "ध"), ("/", "ध्"), ("è", "ध्"), ("u", "न"), ("U", "न्"),
      ("i", "प"), ("I", "प्"), ("Q", "फ"), ("¶", "फ्"), ("c", "ब"), ("C", "ब्"), ("Hk", "भ"), ("H", "भ्"), ("e", "म"), ("E", "म्"), (";", "य"), ("¸", "य्"), ("j", "र"), ("#", "रु"), (":", "रू"), ("y", "ल"), ("Y", "ल्"), ("G", "ळ"), ("o", "व"), ("O", "व्"),
      ("'k", "श"), ("'", "श्"), ("”k", "श"), ("”", "श्"), ("“k", "श"), ("“", "श्"), ("’k", "ष"), ("’", "ष्"), ("\"k", "ष"), ("\"", "ष्"), ("l", "स"), ("L", "स्"), ("g", "ह"), ("º", "ह्"), ("{k", "क्ष"), ("{", "क्ष्"), ("=", "त्र"), ("«", "त्र्"), ("K", "ज्ञ"), ("Jh", "श्री"), ("J", "श्र"),
      ("Ø", "क्र"), ("ç", "प्र"), ("æ", "द्र"), ("Ý", "फ्र"), ("–", "दृ"), ("í", "द्द"), ("ì", "द्द"), ("ks", "ो"), ("kS", "ौ"), ("k", "ा"), ("h", "ी"), ("q", "ु"), ("w", "ू"), ("`", "ृ"), ("s", "े"), ("S", "ै"), ("a", "ं"), ("¡", "ँ"), ("%", "ः"), ("W", "ॅ"), ("+", "़"), ("~", "्"), ("z", "्र"), ("ª", "्र"),
      ("@", "/"), ("&", "-"), ("¼", "("), ("½", ")"), ("]", ","), ("A", "।"), ("*", "'"), ("^", "'"), ("ñ", "॰"), ("}", "द्व"), ("‘k", "श"), ("‘", "श्"), ("Ù", "त्त"), ("ù", "त्त्"), ("0", "0"), ("è", "ध्")]
KD.sort(key=lambda p: -len(p[0]))
CODE = {a: b for a, b in KD}
RX = re.compile("|".join(re.escape(a) for a, _ in KD))
CONS = "[\u0915-\u0939]\u093c?"


def uni(t):
    t = re.sub(r"\s+", " ", (t or "").replace("\n", " ")).strip()
    t = re.sub(r" +(?=[ksSqwhZz`W])", "", t)  # these codes are vowel signs; the PDF sometimes puts a gap before them
    t = re.sub(r"z+", "z", t)
    t = RX.sub(lambda m: CODE[m.group()], t)
    t = re.sub(rf"f((?:{CONS}\u094d)*{CONS}(?:\u094d\u0930)?)", "\\1\u093f", t)  # short i is typed before its letter
    t = re.sub(rf"((?:{CONS}\u094d)*{CONS})([\u093e-\u094c\u0902\u0901]*)Z([\u0902]?)", "\u0930\u094d\\1\\2\\3", t)  # the r-hook is typed after
    for a, b in (("अा", "आ"), ("ाे", "ो"), ("ाै", "ौ"), ("आे", "ओ"), ("आै", "औ"), ("एे", "ऐ"), ("ंु", "ुं"), ("ंू", "ूं"), ("ंि", "िं"), ("़ा", "़ा"), ("्ा", "")):
        t = t.replace(a, b)
    t = re.sub(r"(?<=[\u0900-\u097f])0(?=[\u0900-\u097f\s]|$)", ".", t)  # the PDF types a zero for the dot in short forms
    return re.sub(r"\s+([,)/])", r"\1", t).strip(" -")


VOW = {"ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e"}
IND = {"अ": "a", "आ": "a", "इ": "i", "ई": "i", "उ": "u", "ऊ": "u", "ऋ": "ri", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऑ": "o"}
CON = dict(zip("कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह", "k kh g gh n ch chh j jh n t th d dh n t th d dh n p ph b bh m y r l w sh sh s h".split()))


COMMON = {"रोड": "Road", "मार्ग": "Marg", "कालोनी": "Colony", "कॉलोनी": "Colony", "एन्कलेव": "Enclave", "एनक्लेव": "Enclave", "चौक": "Chowk", "देहरादून": "Dehradun", "मसूरी": "Mussoorie", "बाईपास": "Bypass", "बाइपास": "Bypass", "ऋषिकेश": "Rishikesh", "रायपुर": "Raipur",
          "मुख्य": "Main", "गांव": "Gaon", "ग्रान्ट": "Grant", "ग्रांट": "Grant", "वार्ड": "Ward", "शिमला": "Shimla", "सेलाकुई": "Selaqui", "पार्क": "Park", "स्ट्रीट": "Street", "लेन": "Lane", "कैनाल": "Canal", "हरिद्वार": "Haridwar", "टाउन": "Town", "टाऊन": "Town", "क्लेमेन्ट": "Clement", "हरबर्टपुर": "Herbertpur"}


def latin(t):
    """Readable Latin spelling, so people can search 'Bhaniyawala' without a Hindi keyboard."""
    words = []
    for w in re.split(r"([ (),/-]+)", t):
        if w in COMMON or not re.search(r"[\u0900-\u097f]", w):
            words.append(COMMON.get(w, w))
            continue
        syl, i = [], 0  # [consonants, vowel or None for the unwritten short a]
        while i < len(w):
            c = w[i]
            if c in CON:
                nk = i + 1 < len(w) and w[i + 1] == "़"
                k = "r" if nk and c in "डढ" else "f" if nk and c == "फ" else "z" if nk and c == "ज" else "v" if c == "व" and w[i + 1:i + 3] != "ाल" else CON[c]
                i += 2 if nk else 1
                if i < len(w) and w[i] in VOW:
                    syl.append([k, VOW[w[i]]]); i += 1
                elif i < len(w) and w[i] == "्":
                    syl.append([k, ""]); i += 1
                else:
                    syl.append([k, None])
                continue
            syl.append([IND.get(c, "n" if c in "ंँ" else "" if c in "़्ः" else c), ""])
            i += 1
        for n, (k, v) in enumerate(syl):
            if v is None:  # the short a is silent at the end, and between a voiced syllable and a written vowel
                last = n == len(syl) - 1
                mid = 0 < n < len(syl) - 1 and syl[n - 1][1] != "" and syl[n + 1][1] not in (None, "")
                syl[n][1] = "" if last or mid else "a"
        out = "".join(k + v for k, v in syl)
        words.append(out[:1].upper() + out[1:])
    return re.sub(r"\s+", " ", "".join(words)).strip()


def skeleton(name):
    """Consonants only: 'Mothorowala', 'Mothrowala' and 'मोथरोवाला' all give the same key."""
    t = name.lower().replace("w", "v").replace("ph", "f").replace("ck", "k").replace("q", "k").replace("chh", "ch")
    return re.sub(r"(.)\1+", r"\1", re.sub(r"[aeiouyh]", "", re.sub(r"[^a-z]", "", t)))


def num(v):
    v = re.sub(r"[^\d.]", "", v or "")
    return int(float(v)) if v and v != "." else None


def read_pages(job):
    """Rate rows of a few pages of one PDF."""
    import pymupdf
    name, pages = job
    rows, doc = [], pymupdf.open(SRC / name)
    for pno in pages:
        for tb in doc[pno].find_tables().tables:
            for r in tb.extract():
                n = [num(c) if re.fullmatch(r"[\s\d,./-]*", c or "") else None for c in r]
                rates = [v for v in n[-7:] if v and v >= 100]
                text = [c for c in r if c and re.search(r"[A-Za-z?;>\[]{3}", c)]
                if len(rates) >= 4 and text:
                    rows.append({"office": name[:-4], "page": pno + 1, "cells": len(r), "raw": r, "place": uni(text[0]), "ward": uni(text[1]) if len(text) > 1 else None, "rates": rates})
    return rows


def main():
    import pymupdf
    from concurrent.futures import ProcessPoolExecutor
    jobs = [(f.name, [p]) for f in sorted(SRC.glob("*.pdf")) for p in range(len(pymupdf.open(f)))]
    with ProcessPoolExecutor(4) as ex:
        rows = [r for part in ex.map(read_pages, jobs) for r in part]
    (SRC / "rows.json").write_text(json.dumps(rows, ensure_ascii=False, indent=0), encoding="utf-8")
    return rows


def table(rows):
    """[Hindi, Latin, ward, office, page, land beside the main road, land, flat, shop, farm land] in rupees per square metre."""
    out = []
    for r in rows:
        near = farm = None
        v = r["rates"]
        if len(v) >= 7:
            first = next((c for c in r["raw"][-7:-6] if c), "") or ""
            pair = re.fullmatch(r"\s*([\d.]+)\s*/\s*([\d.]+)\s*", first)
            if pair and abs(float(pair[2]) - 10 * float(pair[1])) < 1:  # lakh per hectare / rupees per sq m
                farm = int(float(pair[2]))
            elif num(first) and num(first) >= v[-6]:
                near = num(first)
        out.append([r["place"], latin(r["place"]), r["ward"], r["office"], r["page"], near, v[-6], v[-5], v[-4], farm])
    return out


if __name__ == "__main__":
    if "again" in sys.argv:  # reuse the rows already read from the PDFs
        R = json.loads((SRC / "rows.json").read_text(encoding="utf-8"))
        for r in R:
            text = [c for c in r["raw"] if c and re.search(r"[A-Za-z?;>\[]{3}", c)]
            r["place"], r["ward"] = uni(text[0]), uni(text[1]) if len(text) > 1 else None
    else:
        R = main()
    T = table(R)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"from": "5 October 2025", "unit": "₹ per sq m", "columns": ["hindi", "name", "ward", "office", "page", "near_road", "land", "flat", "shop", "farm"], "rows": T}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    bad = [t for t in T if not 500 <= t[6] <= 200000 or re.search(r"[\[\]{}|~^`;<>]", t[0])]
    print(len(T), "rows,", len({t[0] for t in T}), "names, near-road", sum(t[5] is not None for t in T), "farm", sum(t[9] is not None for t in T), "land", min(t[6] for t in T), max(t[6] for t in T), "| suspicious", len(bad), bad[:5])
    for t in T[::40]:
        print(t[0][:50], "|", t[1][:60], "|", t[5:])
