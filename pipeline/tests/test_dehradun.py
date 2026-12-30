import build_city
import mb_parse
import mb_sitemap


def test_project_id_from_url():
    assert mb_sitemap.project_id("https://x/arcadia-greens-rajpur-road-dehradun-pdpid-4d4235303938333131") == "5098311"
    assert mb_sitemap.project_id("https://x/no-id") is None


def test_pick_projects_prefers_main_page_and_filters_city():
    pid = "-pdpid-4d4235303938333131"
    urls = ["https://x/a-photo-videos-rajpur-road-dehradun" + pid, "https://x/a-rajpur-road-dehradun" + pid,
            "https://x/b-location-sector-1-noida-pdpid-4d4235303938333132"]
    assert mb_sitemap.pick_projects(urls, "dehradun") == [{"mb_id": "5098311", "url": "https://x/a-rajpur-road-dehradun" + pid}]
    assert mb_sitemap.pick_projects(urls[:1], "dehradun")[0]["url"] == "https://x/a-rajpur-road-dehradun" + pid


def test_city_bounds():
    s, w, n, e = build_city.city_bounds({"bbox": [30.2, 77.85, 30.46, 78.2]})
    assert s < 30.2 and w < 77.85 and n > 30.46 and e > 78.2
    assert build_city.city_bounds({"bounds": [1, 2, 3, 4], "bbox": [0, 0, 0, 0]}) == (1, 2, 3, 4)


def test_project_base_reads_name_and_place():
    html = 'window.SERVER_PRELOADED_STATE_ = {"projectDetailData": {"prjMobileBean": {"infoBean": {"projectName": " Doon Homes ", "devName": "D", "lmtDName": "Rajpur Road"}, "detailBean": {"projArea": "2.5 Acre", "propertyTypeCode": "10021,10002"}}}};'
    b = mb_parse.parse_project_base(html)
    assert (b["name"], b["locality"], b["acres"], b["type_codes"]) == ("Doon Homes", "Rajpur Road", 2.5, ["10021", "10002"])


def test_shared_locations_are_marked():
    s = [{"lat": 30.3, "lng": 78.0} for _ in range(3)] + [{"lat": 30.4, "lng": 78.0} for _ in range(2)]
    assert build_city.mark_shared_locations(s) == 3
    assert [x["loc_approx"] for x in s] == [True] * 3 + [False] * 2


def test_known_bhks_reads_listings_and_text():
    p = {"config_text": "2, 3 BHK Flats", "sale_listings": [{"bhk": 4}], "rent_listings": [{"bhk": None}]}
    assert build_city.known_bhks(p) == [2, 3, 4]
