import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))
import pytest
pytest.importorskip("pyproj")
import outer_towns as o, rera_projects as r


def test_a_known_locality_gets_its_point_and_an_unknown_one_the_whole_town():
    assert o.find("Bahadrabad", "Haridwar") == ("Bahadrabad", "Haridwar", [29.92, 78.044])
    x = o.place({}, "Ranipur More", "Haridwar"); assert x["intown"] == "Haridwar" and x["wide"] >= 5000 and x["dist"] == "Haridwar"
    assert "intown" not in o.place({}, "Roorkee", "Haridwar")


def test_a_name_also_used_in_dehradun_carries_its_town():
    assert o.label("Subhash Nagar", "Haridwar") == "Subhash Nagar (Haridwar)" and o.label("Kankhal", "Haridwar") == "Kankhal"
    assert o.find("Shyampur", "Rishikesh")[0] == "Shyampur (Rishikesh)" and o.find("Shyampur", "Haridwar")[0] == "Shyampur (Haridwar)"


def test_tapovan_is_rishikesh():
    assert o.nearest_town(30.13, 78.325) == "Rishikesh" and o.nearest_town(30.159, 78.287) == "Narendra Nagar" and o.nearest_town(28.6, 77.2) is None


def test_an_individual_builder_has_his_number_under_applicant_details():
    page = "<div>Applicant Details</div><td>Name E-mail Mobile</td><td>A PERSON</td><td>a[dot]b[at]gmail[dot]com</td><td>9000000001</td><div>Development Details</div><td>9000000002</td>"
    assert r.promoter(page) == ("9000000001", "a.b@gmail.com")
