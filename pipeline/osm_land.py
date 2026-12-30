"""Forest, protected land, rivers and main roads from OpenStreetMap.

usage: python osm_land.py <city>  ->  cache/osm/<city>/land_*.json (raw), read by land_layers.py
"""
import sys

import osm_fetch as o

S, W, N, E = o.BBOX
BOX = f"({S},{W},{N},{E})"
QUERIES = {
    "land_forest": f'[out:json][timeout:280];(way["landuse"="forest"]{BOX};relation["landuse"="forest"]{BOX};way["natural"="wood"]{BOX};relation["natural"="wood"]{BOX};way["boundary"~"protected_area|national_park|forest"]{BOX};relation["boundary"~"protected_area|national_park|forest"]{BOX};way["leisure"="nature_reserve"]{BOX};relation["leisure"="nature_reserve"]{BOX};);out geom;',
    "land_water": f'[out:json][timeout:280];(way["waterway"~"river|stream|canal|drain"]{BOX};way["natural"="water"]{BOX};relation["natural"="water"]{BOX};way["waterway"="riverbank"]{BOX};);out geom;',
    "land_roads": f'[out:json][timeout:280];(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|construction|proposed|unclassified)$"]{BOX};way["railway"="rail"]{BOX};way["aeroway"~"aerodrome|runway"]{BOX};);out geom;',
    "land_reserved": f'[out:json][timeout:280];(way["landuse"="military"]{BOX};relation["landuse"="military"]{BOX};way["military"]{BOX};way["aeroway"="aerodrome"]{BOX};relation["aeroway"="aerodrome"]{BOX};);out geom;',
}
if __name__ == "__main__":
    for name, q in QUERIES.items():
        print(name, len(o.overpass(q, name)["elements"]), flush=True)
