import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
import firms as f
import rera_projects as r


def e(name, kind="agent", phones=(), **k):
    return {"name": name, "kind": kind, "phones": list(phones), **k}


def test_same_name_or_phone_becomes_one_entry():
    rows = f.join([e("Doon Homes Pvt. Ltd.", ids=["m1"]), e("DOON HOMES", phones=["9000000001"], ids=["r1"]), e("Ratan Singh", phones=["9000000001"])])
    assert len(rows) == 1 and rows[0]["ids"] == ["m1", "r1"] and rows[0]["also"] == ["Ratan Singh"]


def test_common_names_and_two_channels_are_not_joined():
    assert len(f.join([e("Dehradun Property"), e("Dehradun Property")])) == 2
    assert len(f.join([e("Abcde", "dealer", ["9000000001"], yt="A"), e("Fghij", "dealer", ["9000000001"], yt="B")])) == 2


def test_builders_sharing_a_consultants_phone_stay_apart():
    assert len(f.join([e("Eden Living", "builder", ["9000000001"]), e("Evolve Promoters", "builder", ["9000000001"])])) == 2
    assert len(f.join([e("Windlass Valley", "builder", ["9000000001"]), e("Windlass Developer", "builder", ["9000000001"])])) == 1


def test_only_the_promoters_own_number_is_read():
    page = "<p>Promoter Details</p><td>ACME</td><td>acme[at]gmail[dot]com</td><td>9000000001</td><p>Project Chairman Details</p><td>A B</td><td>9000000002</td>"
    assert r.promoter(page) == ("9000000001", "acme@gmail.com")
    assert r.promoter(page.replace("9000000001", "")) == (None, "acme@gmail.com")


def test_each_number_keeps_its_source_and_doubtful_ones_stay_apart():
    a = e("Doon Homes", phones=["9000000001"], via={"9000000001": "their website"})
    rows = f.join([a, e("Doon Homes", phones=["9000000001", "9000000002"], via={"9000000002": "RERA register"}), e("Doon Homes", phones=["9000000003"], alone=True)])
    assert len(rows) == 2 and rows[0]["phones"] == ["9000000001", "9000000002"] and rows[0]["via"] == ["their website", "RERA register"]


def test_firms_of_the_region_are_kept_and_far_ones_are_not():
    for ad in ("Shyampur, Rishikesh, Dehradun", "Khasra 12, Roorkee, Haridwar, Uttarakhand", "Delhi Road, Roorkee", "Narendra Nagar, Tehri"): assert f.in_region({"addr": ad}, [])
    assert f.in_region({"place": "Haridwar Road"}, []) and f.in_region({"place": "Sector 63 Noida"}, [{"id": "m1"}])
    assert not f.in_region({"place": "Sector 63 Noida (also deals in Dehradun)"}, []) and not f.in_region({"place": "Saharanpur"}, [])


def test_long_lists_of_owners_get_a_short_name():
    n, full = f.short("Mr Brij Bhushan Kaushik, Mr Bimal Nautiyal, Mr. Satish Tyagi, Mrs. Bina Tyagi & Mr. Lalit Nayyar")
    assert n == "Mr Brij Bhushan Kaushik and 4 others" and "Lalit Nayyar" in full
    assert f.short("MONU TYAGI") == ("Monu Tyagi", None)


def test_directory_number_needs_the_same_locality():
    g = {"address": "Kargi Chowk, Haridwar Bypass, Dehradun"}
    assert f.same_place(g, {"kargi"}) and not f.same_place(g, {"rajpur", "bypass", "dehradun"})
