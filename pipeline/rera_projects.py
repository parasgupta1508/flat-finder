"""Promoters (builders) of RERA-registered projects in Dehradun, Haridwar, Tehri (Narendra Nagar, Tapovan) and Pauri districts, from the authority's public register.

  python rera_projects.py [fetch]      keeps pages in cache/gov/rera/p/, writes cache/rera_projects.json (stays on this computer)

Only the promoter's own contact is kept. Chairmen's, members', architects' and engineers' numbers on the same page are left out.
"""
import html, json, re, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).parent; RERA = HERE / "cache/gov/rera"; PAGES = RERA / "p"; BASE = "https://uttarakhandrera.uk.gov.in/"
clean = lambda s: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip(" ,")
text = lambda t: clean(re.sub(r"(?s)<(script|style).*?</\1>|<!--.*?-->", " ", t))
HERE_RX = re.compile(r"(?i)dehradun|rishikesh|vikas ?nagar|doiwala|mussoorie|haridwar|tehri|narendra ?nagar|pauri")


def promoter(t):
    """(phone, email) in the promoter's own row. Builders registered as individuals have an Applicant Details row instead."""
    x = text(t); m = re.search(r"(?:Promoter|Applicant) Details(.*?)(?:Project Chairman|Project Member|RERA Registration Details|Development Details)", x)
    s = m[1] if m else ""; ph = re.search(r"(?<!\d)([6-9]\d{9})(?!\d)", s); em = re.search(r"(?:[\w.+-]+\[dot\])*[\w.+-]+\[at\][\w.-]+(?:\[dot\][\w-]+)+", s)
    return ph and ph[1], em and em[0].replace("[at]", "@").replace("[dot]", ".").lower()


def facts(t):
    """What is being built, how far it is, and the dates given to the authority."""
    x = text(t); g = lambda a, b: (re.search(re.escape(a) + r" : (.{1,60}?) " + re.escape(b), x) or [0, None])[1]
    day = g("Date of Registration", "Address"); m = re.search(r"(\w{3}) (\d\d) .*?(\d{4})$", day or "")
    end = re.search(r"Project End Date : (\d\d)-(\d\d)-(\d{4})", x)
    land = re.search(r"Total Area of Project Land : ([\d.]+) sq Mt", x)
    return {"acres": round(float(land[1]) / 4046.86, 1) if land and 200 < float(land[1]) < 2e6 else None, "what": g("Project Type", "Project End Date"), "status": g("Project Status", "Total Open Area"), "since": m and time.strftime("%Y-%m-%d", time.strptime(" ".join(m.groups()), "%b %d %Y")), "end": end and f"{end[3]}-{end[2]}-{end[1]}"}


def main():
    PAGES.mkdir(parents=True, exist_ok=True); lst = RERA / "projects.html"
    def curl(path, out):   # the server's old TLS is refused by Python; curl reads it, certificate still checked
        subprocess.run(["curl", "-sfL", "-m", "30", "-b", "s=1", "-A", "Mozilla/5.0 (compatible; personal-research)", "-e", BASE + "viewRegisteredProjects", BASE + path, "-o", str(out)], check=True)
    if "fetch" in sys.argv or not lst.exists(): curl("viewRegisteredProjects", lst)
    rows = []
    for b in re.split(r'class="row defalter_result_list"', lst.read_text(encoding="utf-8", errors="replace"))[1:]:
        ad = clean(re.search(r"<p>(.*?)</p>", b, re.S)[1]); td = [clean(x) for x in re.findall(r"<td\s*>(.*?)</td>", b, re.S)]; pid = re.search(r"projectID=(\d+)", b); reg = re.search(r"Reg No\. :\s*([\w/-]+)", b)
        if HERE_RX.search(ad) and pid: rows.append({"pid": pid[1], "project": clean(re.search(r"Project: </span>(.*?)</h1>", b, re.S)[1]), "address": ad, "reg": reg and reg[1], "firm": td[0], "ftype": td[1], "type": td[2], "revoked": td[3]})
    def page(r):
        f = PAGES / f"{r['pid']}.html"
        if not f.exists():
            try: curl(f"viewProjectDetailPage?projectID={r['pid']}", f); time.sleep(.2)
            except Exception as e: r["err"] = str(e)[:60]; return
        t = f.read_text(encoding="utf-8", errors="replace"); r["phone"], r["email"] = promoter(t); r.update(facts(t))
    t0 = time.time()
    with ThreadPoolExecutor(4) as ex: list(ex.map(page, rows))
    (HERE / "cache/rera_projects.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")
    print(len(rows), "projects,", sum(bool(r.get("phone")) for r in rows), "with promoter phone,", sum(bool(r.get("email")) for r in rows), "email, failed", sum("err" in r for r in rows), "revoked", sum(bool(r["revoked"]) for r in rows), round(time.time() - t0), "s")


if __name__ == "__main__": main()
