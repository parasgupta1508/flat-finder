# Flat Finder Dehradun

Live: https://parasgupta1508.github.io/flat-finder/

Dehradun's housing societies on one map, with buy prices, rents, sizes, amenities, ratings and what is nearby. This is a fork of [kairothq/flat-finder](https://github.com/kairothq/flat-finder), which covers Gurugram; the design and most of the code are theirs. Gurugram is still in the city switcher.

## What is different here

- Magicbricks has no project list page for Dehradun, so `pipeline/mb_sitemap.py` finds the projects through its public sitemaps.
- **No bedroom sizes yet.** No Dehradun floor plan has been read, so the bedroom filter is hidden there instead of showing guesses.
- When a budget is set, a society with no known price shows as "not checked yet". The original counts it as a match.
- Where Magicbricks puts several projects on one exact point (70 of them), the card says the location is not known and leaves out nearby distances.
- Prices cover only societies with live listings. Values marked "~" are estimates.
- The site is static on GitHub Pages. The Claude connector (`/mcp`) described below needs Cloudflare and runs only on the original site.

## Houses, plots and land

The **Houses and plots** view covers about 30 km around Dehradun, including the airport, Thano, Doiwala and Selaqui.

| What | Where it comes from | Limits |
|---|---|---|
| Houses, plots, flats | Magicbricks listings; property dealers' YouTube videos of the last 45 days, or 120 days for the popular channels (title and description only) | Pins show the area's centre, because the exact spot is not public. Names and phone numbers are left out. |
| Master plan 2041 | [MDDA draft, July 2026](https://mddaonline.in/index.php/2026/07/10/master-plan-2041-draft/) | A draft, open to objections. Placed by matching rivers and roads: middle error 61 m, a quarter of points more than 143 m. |
| Doon Valley plan 2031 | [MDDA, approved 13 December 2016](https://mddaonline.in/index.php/master-plan/) | Middle error about 30 m on roads and 83 m on rivers. The Thano sheet can be 200 m off and is never used to judge a property. |
| Circle rates | [Registration department, 5 October 2025](https://registration.uk.gov.in/document-category/dehradun-district/) | Converted from an old Hindi font and from per sq m to per gaj. |
| Height and slope | Copernicus 30 m height model | Trees and buildings can add a few metres. |
| Forest, parks, rivers, military land | OpenStreetMap | Not a legal record. Much military land is not mapped. |
| River and flood hint | Our own estimate: distance to a river and height above it | **Not an official flood zone.** The notified flood-plain limits are not published as map data. |
| Upcoming projects and notices | Written by hand in `data/dehradun-projects.json`, each with a date and a link | Status is as of the date shown. Only the Rispana, Bindal and Bhaniyawala–Rishikesh lines are drawn, along today's river or road. Other projects are pins, because no official route map was found. |
| Illegal plotting cases | [MDDA's website](https://mddaonline.in/index.php/illegal-unauthorized-plotting/): case number, order date and address | People's names are left out. Pins mark the area. MDDA's scanned lists hold more cases that are not included, and some cases may be settled. |

Click any spot for its land report. It is a first check, not legal advice.

## The finder page

`web/index.html` is the Dehradun Property Finder. The map fills the screen. Search, quick filters, the map type and *Hide properties* sit on the map; a slim menu opens one panel at a time (More filters, Societies, Dealers, Land plan, Upcoming, Layers, Rates). The panel and the property list both fold away. On a phone they open as sheets from the bottom.

- **Societies** is one list of societies and approved colonies. Approval joins two official lists, RERA registered projects and MDDA approved layouts (`pipeline/approved.py`), matched to adverts by project name or RERA number. A seller's own claim is kept apart and marked as not checked. Private people's names in the MDDA list are left out.
- **Colony names behind MDDA numbers**: the approved-layouts list mostly names the owner's firm. `pipeline/mdda_plans.py` reads MDDA's yearly lists of approved building plans, whose plot addresses give the colony's own name ("ATS Glenvale, layout L-0014/15-16"). The names read by hand are in `data/dehradun-mdda-names.json`. Applicants' names are not kept.
- **Society filters** (`FACETS` in `web/src/finder/society.js`): ticks in one group widen, ticks in different groups narrow. The list and the map always show the same societies.
- **Outlines** (`pipeline/societies.py`): from OpenStreetMap where drawn; else worked out from the lanes behind one entrance; else a dashed circle of the stated acres. An outline is dropped when it differs from the stated size by more than 1.6 times, is shared by two societies, is too big for one, or leaves the society's own point outside. "Closed" means a mapped gate or adverts that say gated (`pipeline/gated.py`); "probably closed" means one way in on the street map, or security listed by the portal.
- **Ratings** (`web/src/finder/rating.js`): government approval, safe land, connectivity, growth, living, hills view, price and rent, each out of 10 with its reasons, or `?` when there is no data. An approval we cannot find is a low mark, never a skipped one, and the weaker of papers and safe land pulls the overall down. The weights follow the buyer (`BUYERS`). The same file makes the red-flag chips and the usual rates of a locality. A flag says what we saw: a name missing on the MDDA or RERA lists is not proof that a colony is illegal.
- **Dealers** (`pipeline/dealers.py`) writes names and areas to the public data, and phone numbers, offices and RERA agents to a private `contacts.json` outside this repo. `npm run build` never contains it; `npm run build:mine` adds it. The live page is published with the numbers, with the dealers' agreement as confirmed by the owner. The file itself stays out of this branch.
  `pipeline/firms.py` then joins them with RERA promoters (`rera_projects.py`), the RealEstateIndia directory (`directory_crawl.py`), Magicbricks agents and firms' own websites (`firm_sites.py`, `data/firm-sites.json`) into one list in the same private file. `guess_sites.py` finds firms' own websites by name and `grotal.py` reads an open directory. Firms with an office or a property in Dehradun, Rishikesh, Mussoorie, Haridwar, Roorkee or Narendra Nagar are kept. RERA lists builders registered as individuals under "Applicant Details", so they come with their number too; a number given by several unrelated builders is marked as perhaps their consultant's. Each number keeps its source (`via`). Two entries join only on the same phone or exact name. Numbers found by hand go in `extra_phones.json` beside it. Run it after every `dealers.py`.

- **Land plan** answers one question: is this land allowed for a home, a shop, a farm or industry? Green is allowed, red is not. Each of the six land uses can also be shown alone.
- **Layers** is one flat list, each with its source.
- **Upcoming** lists roads and projects by stage: being built, waiting, proposed only. Text and sources are in `data/dehradun-projects.json`; routes come from the state public works plan 2026–31 (`pipeline/upcoming.py`). Each one can show the properties within 2 km.
- **Add** keeps a property you found yourself, with your location, rate, size and the dealer's or owner's phone. It is saved in your browser only (`localStorage`), never sent anywhere. *Saved* can write these to a file and load it on another device.

- **Sources**: Magicbricks, Square Yards, RealEstateIndia and dealers' YouTube videos. 99acres, Housing.com and Makaan refuse automated reading, and Facebook and Instagram need a login, so a visitor adds those links by hand (kept in their browser only).
- **Location** is graded from evidence, not from the portal's word: society known, seller's own pin, name only, area only, none. The rules are at the top of `pipeline/build_finder.py`. Known wrong points are listed with their source in `data/dehradun-place-fixes.json`.
- **Shortlist** orders the matching homes by the priorities under "Ranked by" (`shortlist` in `web/src/finder/logic.js`). Anything unknown is said, not guessed.
- **Towns next to Dehradun** (`pipeline/outer_towns.py`, points in `data/outer-places.json`). The land plan, flood and height data stop at the Dehradun box, so homes in Haridwar district have no land check and no score. A locality with no known point is shown as a circle over its whole town. Haridwar district is kept apart by `dist`, because many colonies there share a name with one in Dehradun.
- **Purposes** (`PURPOSES` in `web/src/finder/plan.js`) set the filters and score every 500 m square of the valley, listed or not. Good squares side by side make a *target area*. A price needs 5 different offers: one dealer repeating a rate counts once.
- **Master plan** filters keep homes standing mostly on the chosen land use and paint that land. Click any empty spot to read land use, acres, distances and warnings, and save it with a note.
- **Upcoming roads** are traced from published descriptions; each line says how. Roads whose route is not public have no line.
- **Everyday places** come from OpenStreetMap and are incomplete. Traffic jam spots are those the traffic police named (`data/dehradun-jams.json`). Water supply, power cuts and phone signal have no public data.
- **Views** come from the seller's words, or are suggested by the land (marked "?").

```bash
cd pipeline
python portal_crawl.py squareyards && python portal_crawl.py realestateindia   # delete their cache folders first for new listings
python osm_extra.py
uv run --with numpy --with pyproj --with scipy python upcoming.py     # roads being built or planned
uv run --with numpy --with pyproj --with scipy python life.py         # schools, hospitals, malls, jams
python landmarks.py    # after build_finder and societies: km by road to Clock Tower, zoo, ISBT, airport …
uv run --with numpy --with pyproj --with pillow python steep_layer.py
uv run --with numpy --with pyproj --with scipy python build_finder.py cache/yt/details.jsonl   # after build_homes.py and the scripts above; also writes grid.json
python mdda_plans.py fetch                                        # before approved.py; needs pdftotext
uv run --with pymupdf --with numpy --with pyproj python approved.py fetch     # last, after build_finder.py: official approved lists
python gated.py                                                   # after the Magicbricks pages
uv run --with shapely --with networkx python societies.py fetch   # after approved.py
python outer_crawl.py squareyards && python outer_crawl.py magicbricks && python outer_crawl.py realestateindia   # towns next to Dehradun; a refusal (429) stops the site
python rera_projects.py fetch
uv run --with numpy --with pyproj --with scipy python outer_towns.py   # after societies.py: adds Haridwar, Roorkee, Rishikesh, Narendra Nagar
python dealers.py <dealers> fetch                                 # after outer_towns.py
python directory_crawl.py && python firm_sites.py && python grotal.py && python guess_sites.py <dealers> && python firms.py <dealers>
```

## Refresh the Dehradun data and publish

```bash
cd pipeline            # on Windows set PYTHONUTF8=1 first
python mb_sitemap.py dehradun
python mb_crawl.py projects dehradun     # delete pipeline/cache first to get new prices
python osm_fetch.py dehradun
python build_city.py dehradun
python osm_land.py dehradun
python mb_listings.py dehradun           # houses and plots, slow on purpose
U="uv run --with numpy --with scipy --with pyproj --with pillow --with rasterio --with pymupdf python"
$U circle_rates.py                       # needs the PDFs in cache/gov/circle
$U gov_layers.py dehradun plans pictures terrain   # needs the plan sheets and their fits in cache/gov
$U yt_channels.py <dealers>/cache          # needs --with yt-dlp; newest videos of the popular channels
$U yt_merge.py <dealers>                   # writes cache/yt/properties.json and details.jsonl
$U build_homes.py dehradun cache/yt/properties.json <dealers>
python gov_news.py fetch                 # reads the official pages and prints what is new
python gov_news.py build                 # after updating data/dehradun-projects.json by hand
cd ../web && npm ci && npm run build
bash ../pipeline/publish.sh              # pushes web/dist to the gh-pages branch
```

---

The rest of this file is the original project's README.

# Flat Finder

Every housing society in a city on one night map. Set the smallest bedroom you can live with, size, BHK, amenities and budget, and watch the societies that fit light up. Every number links to where it came from.

Gurugram is first: about 2,700 projects from Magicbricks, building outlines from OpenStreetMap, and a set of societies verified by reading builder brochures and HRERA plans.

## What the colours mean

- **Bright**: matches your search.
- **Amber**: likely. The rooms we have read pass, but not every bedroom has been read yet.
- **Faint outline**: not checked yet. We have no room sizes for it, so it is neither a pass nor a fail.
- **Dark**: does not match.

Building shapes come from OpenStreetMap where they are mapped. Where they are not, towers are drawn from the listed tower count and say "approximate shape" on the card. Shapes are visual only; data numbers are never estimated.

## How bedroom sizes are read

Four sources, most trusted first. Each unit on a card says which one it came from.

1. **Checked by hand**: rooms read from builder brochures or HRERA plans by a person, page cited (`data/verified/<city>.json`).
2. **OCR of a floor plan image**: macOS's built-in text recognition reads every printed size on the plan; code pairs each size with its own room label and takes the smallest bedroom. Free and local (`pipeline/plan_ocr.py`). Where Jev also read the plan, the two must agree within 2 inches.
3. **OCR of brochures and HRERA filings**: the same reading on brochure pages and HRERA "approved building plans" (`pipeline/brochure_ocr.py`, `pipeline/hrera.py`). A page can hold two unit plans, so these are never "complete": a failing room still fails, passing rooms only make a society "likely".
4. **Jev (TypeSafe)**: a fast typed-decision model that answers multiple-choice and yes/no questions about the plan image (`pipeline/jev_reader.py`). Used as a cross-check and a fallback. In spot checks it overstated a room about 1 time in 10, so a Jev-only reading is never more than "likely".

Bedrooms under 8 ft wide are dropped as mis-pairings. Plans that are 3D renders without printed sizes are skipped.

## Buy or rent

Every society shows buy prices and monthly rents per BHK: medians, ranges and counts of live Magicbricks listings (22,018 homes for sale and 7,371 for rent in Gurugram). Where a society has no listings, the site shows **our estimate, marked "~"**, with the working shown:

- rent from price (or price from rent) using the rental yield measured on 960 society and BHK pairs that have both (about 2.5% of the price per year, correlation between log price and log rent 0.91), using the locality's own yield where it has at least 4 pairs;
- when there are no listings at all, unit size x the project's price per sq ft, then rent via yield.

Cards also show resident ratings by category, review snippets, the 5-year price per sq ft trend, and links to Google Maps (with Google reviews) and directions.

## Download the data

- `/data/gurgaon-societies.csv`: one row per society (location, type, listings, buy and rent medians and estimates per BHK, ratings, amenities, links).
- `/data/gurgaon-units.csv`: one row per unit type, with bedroom sizes and sources.
- "Export these results" on the site downloads whatever your filters currently match.

## Use it inside Claude (connector)

Flat Finder is an MCP server at `https://flat-finder.pages.dev/mcp`. In Claude, add a custom connector with that URL, then ask things like "3 BHK in Gurgaon under ₹80k rent, every bedroom at least 11 by 12, park within 500 m". Tools: `search_societies` (any sector, budget, size, amenity, distance; up to 200 results per call), `breakdown` (group by sector, BHK, amenity, metro distance or rent band), `list_localities`, `get_society` (with reviews and rating categories), `compare_societies`. Listing prices that look like typos are flagged with a reason and not used for filtering.

## Search from a terminal

```bash
npx github:kairothq/flat-finder --bhk 3,4 --min-bedroom "11'3x12'3" --min-sqft 1620 --amenity squash --likely
npx github:kairothq/flat-finder --bhk 3 --max-rent 80k --amenity pool
```

## Use it with Claude Code

`skills/flat-finder/SKILL.md` is a Claude Code skill. Copy it into `~/.claude/skills/flat-finder/` and ask Claude to "add Bangalore to flat finder", "verify Ireo Skyon", or "find me a 3 BHK with every bedroom at least 11 by 12 feet". It follows the same rules as this repo: primary sources first, never estimate, every number keeps its page.

## Run it

```bash
# data
cd pipeline
python3 mb_crawl.py list gurgaon && python3 mb_crawl.py projects gurgaon   # polite, cached, resumable
python3 osm_fetch.py gurgaon
python3 build_city.py gurgaon                                               # -> web/public/data/

# site
cd ../web && npm install && npm run dev
```

Tests: `cd pipeline && uv run --with pytest pytest` and `cd web && npx vitest run --root .. cli web/src`.

Cities live in `data/cities.json`. Gurugram is built; Bengaluru and Mumbai are configured and need the pipeline run (see the skill, Job 2).

Press `/` to search for a society. The Streets button switches to a street map with road and sector names.

Useful links: `?city=gurgaon`, `?map=streets` or `?map=light`, `?preset=divy` loads the example search, `?open=<society id>` opens one society, `?nointro` skips the globe fly-in.

## Add verified research

Verified rows live in `data/verified/<city>.json`. Each unit type lists its bedrooms exactly as printed (`12'10"x16'4"` or millimetres `3350x3750`) with the source URL and page. Open a pull request, or use "Research this society" on any card to request one.

## Sources

Magicbricks project pages (listing facts, live sale and rent listings, resident ratings and reviews), OpenStreetMap contributors (outlines, ODbL), Esri World Imagery (basemap), OpenFreeMap (roads and city buildings), HRERA Gurugram and builder brochures (verified rows).
