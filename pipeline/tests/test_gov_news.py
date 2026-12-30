"""Projects, notices and MDDA cases."""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).parent.parent
sys.path.insert(0, str(ROOT))
import gov_news as g

PLACES = g.known_places()
PAGE = "<p>Case No: L/0117/2026</p><p>Defendant Name: Shri A Person</p><p>Order Date: 24-10-2026</p><b>Unauthorized Construction Details:</b> Illegal Plotting <b>Site Address:</b> Bullawala, tehsil doiwala, Dehradun <a>Order Copy</a> <a>Read more</a> <p>Case No: C/1273/2026</p><p>Defendant Name: B</p><p>Order Date: 02-11-2026</p>Unauthorized Construction Details: Unauthorized Construction Site Address: Soda Saroli Thano, Dehradun. Order Copy"


def test_a_case_is_read_without_the_persons_name():
    a, b = g.parse_cases(PAGE)
    assert a == {"case": "L/0117/2026", "date": "2026-10-24", "type": "Illegal Plotting", "address": "Bullawala, tehsil doiwala, Dehradun"}
    assert g.is_plotting(a) and not g.is_plotting(b)
    assert "Person" not in str(a)


def test_a_village_wins_over_the_road_or_tehsil_beside_it():
    at = lambda t: (g.spot(t, PLACES) or [None])[0]
    assert at("Bullawala Tarkol Road, Doiwala, Dehradun") == "Bullawala"
    assert at("Near Jeet Market, Kidduwala, Raipur Road, Dehradun") == "Kidduwala"
    assert at("Fatehpur Taanda, Majrigrant, Tehsil Doiwala, Dehradun") == "Mazri Grant"
    assert at("Beside UPES, Kandoli, Dehradun") == "Kandhauli"  # not the Kandoli inside the city


def test_a_place_with_a_namesake_elsewhere_stays_off_the_map():
    for t in ("Dehradun", "Chak Jogiwala mafi, Chhiddarwala, Dehradun", "Mednipur, Badripur, Shimla Bypas Road, Dehradun", "Gram Badwala, Main Chakrata Road"):
        assert g.spot(t, PLACES) is None, t


def test_public_file_is_complete_and_holds_no_names():
    t = (ROOT.parent / "web" / "public" / "data" / "gov" / "news.json").read_text(encoding="utf-8")
    d = json.loads(t)
    assert not re.search(r"(?<!\d)[6-9]\d{9}(?!\d)|Defendant|\bShri\b|\bSmt\b", t)
    assert len(d["cases"]) >= 130 and sum("lat" in c for c in d["cases"]) >= 115
    for p in d["projects"]:
        assert p["status"] in ("open", "building", "waiting", "planned", "disputed", "dropped") and re.fullmatch(r"\d{4}-\d\d-\d\d", p["asof"])
        assert p["text"] and p["buyer"] and all(u.startswith("https://") for _, u in p["src"]) and p["src"]
        for y, x in filter(None, (p.get("at"), p.get("to"))):
            assert 30.0 < y < 30.62 and 77.6 < x < 78.4
    assert all(n["src"] and n["date"] <= d["made"] for n in d["notices"])
