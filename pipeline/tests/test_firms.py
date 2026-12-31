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


def test_only_dehradun_firms_are_kept():
    dun, rishikesh, vikas = {"area": "Mussoorie Road", "lat": 30.38, "lng": 78.07}, {"area": "Tapovan", "lat": 30.13, "lng": 78.32}, {"area": "Vikasnagar", "lat": 30.47, "lng": 77.77}
    assert f.in_dehradun({}, [dun, rishikesh]) and f.in_dehradun({}, [vikas]) and not f.in_dehradun({}, [rishikesh])
    assert f.in_dehradun({"place": "Haridwar Road"}, []) and f.in_dehradun({"addr": "Mussoorie Road, Dehradun"}, [])
    assert not f.in_dehradun({"place": "Sector 63 Noida (also deals in Dehradun)"}, []) and not f.in_dehradun({"addr": "Shyampur, Rishikesh, Dehradun"}, [])


def test_directory_number_needs_the_same_locality():
    g = {"address": "Kargi Chowk, Haridwar Bypass, Dehradun"}
    assert f.same_place(g, {"kargi"}) and not f.same_place(g, {"rajpur", "bypass", "dehradun"})
