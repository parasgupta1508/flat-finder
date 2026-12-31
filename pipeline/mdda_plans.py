"""Colony names in MDDA's yearly lists of approved building plans (2013-14 to today).

  PYTHONUTF8=1 python mdda_plans.py [fetch]     # needs pdftotext; before approved.py

Source: https://mddaonline.in/index.php/approved-maps/ ("Maps Approved" years only; "Maps Submitted" years are not approvals).
The approved-layouts list mostly gives the owner's firm. The plot addresses in these lists give the colony's own name.
Writes cache/gov/plans.json: for each colony the number of different plots with an approved house plan, and its village. Applicants' names are never kept.
"""
import collections, json, pathlib, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import gov_news as G
HERE = pathlib.Path(__file__).resolve().parent; RAW = HERE / "cache/gov/maps"; PAGE = "https://mddaonline.in/index.php/approved-maps/"
END = set("ENCLAVE VIHAR VALLEY VALLY ESTATE ESTATES GREEN GREENS GARDEN GARDENS HEIGHTS RESIDENCY RESIDENCIES CITY COLONY COLONEY PURAM KUNJ TOWNSHIP HILLS VILLAS HOMES MEADOWS WOODS RETREAT PARK LOK FOOTHILLS VISTA APARTMENT APARTMENTS".split())
STOP = set("OF AT IN THE NO PLOT MAUZA MOUZA VILL VILLAGE PARGANA DISTT DIST DEHRADUN DEHRA DUN DOON PARWA PARWADOON CENTRAL PACHWA PACHWADOON KENDRIYA ROAD NEAR BEHIND OPP OPPOSITE KH KHASRA TEHSIL LAYOUT APPROVED MDDA BY AS KNOWN ALSO SITUATED AND NAME PART LANE BLOCK SECTOR KA KHA GA CHA HOUSE FLAT UTTARAKHAND UTTRAKHAND UTTARKHAND LAND MIN NA NIL SITE AREA PHASE UK D M S P C B A E F G R H PRESENTLY WARD STREET TO FOR DO PVT LTD PLOTS FROM ON MANDIR CHOWK SCHOOL THIS UNDER PROPOSED NEW OLD MR SMT PLO NUMBER LAY OUT PLAN NAMED CALLED FORM APPROVAL DULY PLT ADDRESS GALI MARG MOHALLA WALI WALA MAFI KALAN KHURD GRANT KNOW SHRI PO PS VIL DDN DEHARADUN DEHRADOON PIN INDIA RESIDENTIAL RESI RESIDANTIAL PROJECT STAFF COOPERATIVE OPERATIVE CO SOCIETY HOUSING".split())
key = lambda s: re.sub(r"[^a-z0-9]", "", re.sub(r"\b(phase|ph)[\s-]*\w+$|\b(the|society|apartments?|project|colony|coloney|residential)\b", "", s, flags=re.I).lower())
PLOT = re.compile(r"(?:PLOT|PLT|PLO|HOUSE|H)\W{0,3}(?:NO|NUMBER|NOS)?\W{0,5}((?:[A-Z]{1,2}\W?)?\d{1,3}\W?[A-Z]?)\b")


def fetch():
    RAW.mkdir(parents=True, exist_ok=True); page = subprocess.run(["curl", "-sL", "-m", "40", PAGE], capture_output=True).stdout.decode("utf-8", "replace")
    todo = {}
    for u, t in re.findall(r'<a[^>]+href="([^"]+\.pdf)"[^>]*>\s*(?:<[^a/][^>]*>\s*)*([^<]*Maps Approved in the Year[^<]*)', page):
        y = re.search(r"(?:20)?(\d\d)-(?:20)?(\d\d)", t); todo.setdefault(f"m{y[1]}{y[2]}", u)
    def one(it):
        f = RAW / f"{it[0]}.pdf"; subprocess.run(["curl", "-sL", "-m", "100", it[1], "-o", str(f)]); subprocess.run(["pdftotext", str(f), str(f.with_suffix(".txt"))])
    with ThreadPoolExecutor(3) as ex: list(ex.map(one, todo.items()))


def texts():
    out = {}
    for f in sorted(RAW.glob("m*.txt")):
        t = f.read_text(encoding="utf-8", errors="replace").upper().replace("’", "'").replace("‘", "'").replace("‐", "-").replace("A.T.S", "ATS")
        out[f.stem[1:]] = re.sub(r"\s+", " ", t)
    return out


def main():
    if "fetch" in sys.argv: fetch()
    areas = json.loads((HERE.parent / "data/dehradun-areas.json").read_text(encoding="utf-8")); T = texts()
    known = json.loads((HERE.parent / "data/dehradun-mdda-names.json").read_text(encoding="utf-8"))["rows"]
    plots, vill, names, years = collections.defaultdict(set), collections.defaultdict(collections.Counter), collections.defaultdict(collections.Counter), collections.defaultdict(set)
    def seen(k, name, t, a, b, y):
        p = PLOT.findall(t[max(0, a - 45):a]) or PLOT.findall(t[b:b + 22])
        if p: plots[k].add(re.sub(r"\W", "", p[-1]))
        names[k][name] += 1; years[k].add(y); v = G.spot(t[b:b + 95], areas)
        if v: vill[k][v] += 1
    taken = []
    for r in known:
        for y, t in T.items():
            for m in re.finditer(r["re"], t): seen(key(r["name"]), r["name"], t, m.start(), m.end(), y)
    odd = re.compile("|".join(r["re"] for r in known))
    for y, t in T.items():
        toks = [(m[0], m.start(), m.end()) for m in re.finditer(r"[A-Z']+", t)]
        for i, (w, a, b) in enumerate(toks):
            if w not in END: continue
            n, j = [w], i - 1
            while j >= 0 and len(n) < 4 and toks[j][0] not in STOP and re.fullmatch(r" ?-? ?", t[toks[j][2]:toks[j + 1][1]]): n.insert(0, toks[j][0]); j -= 1
            name = " ".join(n); k = key(name)
            if len(n) < 2 or len(k) < 6 or odd.search(name) or i + 1 < len(toks) and toks[i + 1][0] in END | {"EXTENSION", "ENCLAVE"}: continue
            seen(k, name.title(), t, toks[j + 1][1], b, y)
    out = []
    for k, p in plots.items():
        hand = any(key(r["name"]) == k for r in known); v = vill[k].most_common(1); n = sum(vill[k].values())
        if not hand and (len(p) < 3 or not v or v[0][1] < .5 * n): continue
        out.append({"key": k, "name": names[k].most_common(1)[0][0], "n": len(p), "from": min(years[k]), "area": v[0][0][0] if v else None, "lat": v[0][0][1] if v else None, "lng": v[0][0][2] if v else None})
    out.sort(key=lambda r: -r["n"]); (HERE / "cache/gov/plans.json").write_text(json.dumps(out, ensure_ascii=False, indent=0), encoding="utf-8")
    print(len(out), "colonies with approved house plans;", [(r["name"], r["n"], r["area"]) for r in out][:130])


if __name__ == "__main__": main()
