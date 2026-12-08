#!/usr/bin/env python3
"""Build map v4 from geoBoundaries ADM1 with river-aligned Vojvodina/Belgrade split."""
from __future__ import annotations

import json
from datetime import date
from pathlib import Path

from pyproj import Transformer
from shapely.geometry import Point, Polygon, mapping, shape
from shapely.ops import transform, unary_union

ROOT = Path(__file__).resolve().parents[1]
SOURCE_DIR = ROOT / 'prisma/data/sources'
OUT = ROOT / 'prisma/data/map-v4.json'

CITIES = [
    ('Subotica', 46.100, 19.667, 'Sever'),
    ('Novi Sad', 45.267, 19.833, 'Vojvodina'),
    ('Beograd', 44.817, 20.457, 'Beogradska i severoistočna oblast'),
    ('Ub', 44.456, 20.073, 'Zapadno-centralna oblast'),
    ('Užice', 43.856, 19.842, 'Jugozapad'),
    ('Kragujevac', 44.013, 20.911, 'Centralna oblast'),
    ('Niš', 43.321, 21.896, 'Istok i jugoistok'),
    ('Priština', 42.662, 21.165, 'Jug, Kosovo'),
]

# Each game region follows the borders of one or more adjacent official districts.
GROUPS = [
    {'RS-01', 'RS-03'},
    {'RS-02', 'RS-04', 'RS-05', 'RS-06', 'RS-07'},
    {'RS-00', 'RS-10', 'RS-11'},
    {'RS-08', 'RS-09'},
    {'RS-16', 'RS-17', 'RS-18'},
    {'RS-12', 'RS-13', 'RS-19'},
    {'RS-14', 'RS-15', 'RS-20', 'RS-21', 'RS-22', 'RS-23', 'RS-24'},
    {'XKX-ALL'},
]

SOURCES = {
    'srb': {
        'file': SOURCE_DIR / 'geoboundaries-srb-adm1.geojson',
        'codes': 'shapeISO',
        'country': 'Serbia',
    },
    'xkx': {
        'file': SOURCE_DIR / 'geoboundaries-xkx-adm1.geojson',
        'codes': 'shapeID',
        'country': 'Kosovo',
    },
}


def valid(geom):
    return geom if geom.is_valid else geom.buffer(0)


def fill_interior_rings(geom):
    """Treat source-data interior holes as part of a solid game territory."""
    polygons = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
    return valid(unary_union([Polygon(polygon.exterior) for polygon in polygons]))


def main():
    districts = {}
    country_shapes = {}
    for key, source in SOURCES.items():
        data = json.loads(source['file'].read_text())
        country_shapes[key] = valid(unary_union([shape(feature['geometry']) for feature in data['features']]))
        for feature in data['features']:
            code = feature['properties'][source['codes']]
            districts[code] = valid(shape(feature['geometry']))

    # The Kosovo source uses un-coded district records; group all seven of them together.
    kosovo_codes = {feature['properties']['shapeID'] for feature in json.loads(SOURCES['xkx']['file'].read_text())['features']}
    groups = [set(group) for group in GROUPS]
    groups[-1] = kosovo_codes
    grouped_codes = set().union(*groups)
    if grouped_codes != set(districts):
        raise SystemExit(f'District assignment mismatch: missing={set(districts)-grouped_codes}, extra={grouped_codes-set(districts)}')

    forward = Transformer.from_crs('EPSG:4326', 'EPSG:32634', always_xy=True).transform
    backward = Transformer.from_crs('EPSG:32634', 'EPSG:4326', always_xy=True).transform
    projected = {code: valid(transform(forward, geom)) for code, geom in districts.items()}
    kosovo_outline = valid(transform(forward, country_shapes['xkx']))
    territory_geoms = [
        fill_interior_rings(valid(unary_union([projected[code] for code in group]).difference(kosovo_outline)))
        for group in groups[:-1]
    ] + [fill_interior_rings(valid(unary_union([projected[code] for code in groups[-1]])))]
    map_outline = valid(unary_union([transform(forward, geom) for geom in country_shapes.values()]))

    cities_projected = [(name, lat, lon, region, *forward(lon, lat)) for name, lat, lon, region in CITIES]
    features = []
    for index, (name, lat, lon, region, x, y) in enumerate(cities_projected):
        territory = territory_geoms[index]
        if territory.is_empty or not territory.is_valid or not territory.covers(Point(x, y)):
            raise SystemExit(f'Territory does not validly contain its pin: {name}')
        if territory.geom_type not in ('Polygon', 'MultiPolygon'):
            raise SystemExit(f'Unexpected territory geometry for {name}: {territory.geom_type}')
        features.append({
            'type': 'Feature',
            'properties': {'cityName': name, 'latitude': lat, 'longitude': lon, 'areaLabel': region, 'displayOrder': index + 1},
            'geometry': mapping(transform(backward, territory)),
        })

    union = valid(unary_union(territory_geoms))
    uncovered = map_outline.difference(union).area / map_outline.area
    overlap = sum(geom.area for geom in territory_geoms) - union.area
    overlap_ratio = max(0.0, overlap / map_outline.area)
    components = [len(geom.geoms) if geom.geom_type == 'MultiPolygon' else 1 for geom in territory_geoms]
    if uncovered > 0.0001 or overlap_ratio > 0.0001:
        raise SystemExit(f'Coverage validation failed: uncovered={uncovered:.8%}, overlap={overlap_ratio:.8%}')
    if any(count > 3 for count in components):
        raise SystemExit(f'Unexpectedly fragmented territory components: {components}')

    data = {
        'name': 'APOEN administrativna mapa',
        'version': 4,
        'createdAt': date.today().isoformat(),
        'source': 'geoBoundaries gbOpen ADM1: Serbia SRB-ADM1-41074048 (OpenStreetMap/Wambacher, 2017); Kosovo XKX-ADM1-2360587 (OpenStreetMap/osm-boundaries.com, 2021)',
        'license': 'Serbia ADM1: Open Data Commons Open Database License 1.0; Kosovo ADM1: Creative Commons Attribution-ShareAlike 2.0; geoBoundaries acknowledgement: CC BY 4.0',
        'attribution': 'Administrative district boundaries: geoBoundaries (www.geoboundaries.org), Serbia SRB-ADM1-41074048 (OpenStreetMap/Wambacher, ODbL 1.0) and Kosovo XKX-ADM1-2360587 (OpenStreetMap/osm-boundaries.com, CC BY-SA 2.0). Districts are grouped into fictional game territories.',
        'outlineGeoJson': {'type': 'FeatureCollection', 'features': [
            {'type': 'Feature', 'properties': {'name': 'Serbia'}, 'geometry': mapping(country_shapes['srb'])},
            {'type': 'Feature', 'properties': {'name': 'Kosovo'}, 'geometry': mapping(country_shapes['xkx'])},
        ]},
        'territories': {'type': 'FeatureCollection', 'features': features},
        'validation': {
            'territoryCount': len(territory_geoms),
            'districtCount': len(districts),
            'uncoveredAreaPercent': uncovered * 100,
            'overlapAreaPercent': overlap_ratio * 100,
            'componentsPerTerritory': components,
            'interiorRingsPerTerritory': [
                sum(len(polygon.interiors) for polygon in (list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]))
                for geom in territory_geoms
            ],
            'sourceHolePolicy': 'interior rings filled for solid, uninterrupted game territories',
            'riverSplit': 'South Banat district assigned to Novi Sad territory so the Danube is the natural Vojvodina/Belgrade divide',
            'projection': 'EPSG:32634',
        },
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(json.dumps(data['validation'], indent=2))
    print(f'Wrote {OUT} ({OUT.stat().st_size:,} bytes)')


if __name__ == '__main__':
    main()
