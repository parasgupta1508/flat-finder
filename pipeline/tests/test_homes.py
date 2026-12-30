"""Houses, plots, circle rates and land rules added for Dehradun."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent.parent))
import build_homes as b
import circle_rates as c


def test_phone_numbers_never_stay_in_a_title():
    for t in ("Plot in Thano 9812345678", "Plot in Thano | +91 98123 45678", "Plot in Thano call 98123-45678", "Plot in Thano 981234567"):
        assert b.clean_title(t) == "Plot in Thano", t
    assert b.clean_title("200 gaj plot ₹45 lakh #dehradun") == "200 gaj plot ₹45 lakh"


def test_sizes_convert_and_bigha_is_left_alone():
    assert b.sqft("200", "Sq-yrd") == 1800 and b.sqft("1,000", "Sq-ft") == 1000 and b.sqft("100", "Sq-m") == 1076
    assert b.sqft("3", "Bigha") is None and b.sqft(None, None) is None


def listing(**k):
    return {"id": "1", "type": "Residential Plot", "deal": "Sale", "bhk": None, "price": 1800000, "covered": None, "covered_unit": None, "sqft": None, "plot": "100", "plot_unit": "Gaj", "lat": 30.23456, "lng": 78.20567, "locality": "Thano", "city": "Dehradun",
            "facing": None, "road_m": "30", "own": None, "furnished": None, "status": None, "posted": "2026-12-01", "seller_type": "Owner", "seller": "A Person", "company": "A Person", "seller_id": "9", "url": "https://x", **k}


def test_listing_keeps_no_name_and_rounds_the_point():
    x = next(b.from_magicbricks([listing()]))
    assert "A Person" not in str(x) and (x["lat"], x["lng"]) == (30.235, 78.206)
    assert x["rate"] == 18000 and x["road"] is None and x["road_listed"] == 30


def test_impossible_price_is_flagged_and_gives_no_rate():
    x = next(b.from_magicbricks([listing(price=18000)]))
    assert x["odd"] and x["rate"] is None


def test_same_home_posted_twice_is_shown_once():
    a, d = (next(b.from_magicbricks([listing(id=i, posted=p)])) for i, p in (("1", "2026-12-01"), ("2", "2026-12-20")))
    out = b.dedupe([a, d])
    assert len(out) == 1 and out[0]["id"] == "m2" and out[0]["same"] == 2


def test_old_hindi_font_becomes_real_hindi():
    assert c.uni("jktiqj jksM") == "राजपुर रोड"
    assert c.uni("n”kZuh") == "दर्शनी"
    assert c.uni("fMLisUljh jksM") == "डिस्पेन्सरी रोड"
    assert c.latin("मोथरोवाला") == "Mothrowala" and c.latin("राजपुर रोड") == "Rajpur Road"


def test_circle_rate_needs_a_close_spelling():
    row = lambda name, land: ["", name, None, "x", 1, None, land, 0, 0, None]
    rows = [row("Bhanwala", 4500), row("Mothrowala", 20000), row("Thano", 10000), row("Tehni", 1)]
    got = b.circle_match({"Bhaniyawala", "Mothorowala", "Thano"}, rows)
    assert "Bhaniyawala" not in got and got["Mothorowala"][0] == 16720 and got["Thano"] == [8360, 8360, 1]


def test_public_homes_file_has_no_private_fields():
    import json
    import re
    f = b.WEB / "dehradun-homes.json"
    d = json.loads(f.read_text(encoding="utf-8"))
    assert not {"seller", "company", "seller_id", "phones", "emails"} & {k for x in d["items"] for k in x}
    assert not [t for x in d["items"] for t in (x.get("title") or "", x.get("dealer") or "") if re.search(r"(?:\d[\s-]?){9,}", t)]


def test_a_video_about_kandoli_means_the_village_near_upes():
    p = b.right_places({"Kandoli": (30.34, 78.07), "Kandhauli": (30.377, 77.957), "Kalyanpur": (30.465, 77.766), "Thano": (30.2, 78.2)})
    assert p["Kandoli"] == (30.377, 77.957) and "Kalyanpur" not in p and p["Thano"] == (30.2, 78.2)
