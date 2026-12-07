#!/usr/bin/env python3
"""Build the versioned MVP game territories from the attributed geoBoundaries inputs.

Requires shapely, pyproj and scipy. This is a preparation tool; the app reads the
committed GeoJSON and never generates boundaries at request time.
"""
from __future__ import annotations

import json
from datetime import date
from pathlib import Path

from pyproj import Transformer
from scipy.spatial import Voronoi
from shapely.geometry import MultiPoint, Point, Polygon, mapping, shape
from shapely.ops import transform, unary_union

ROOT = Path(__file__).resolve().parents[1]
INPUTS = [Path('/tmp/apoen-srb.geojson'), Path('/tmp/apoen-xkx.geojson')]
OUT = ROOT / 'prisma/data/map-v1.json'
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

def read_boundary(path: Path):
    data = json.loads(path.read_text())
    return shape(data['features'][0]['geometry'])

def clean(geom):
    return geom.buffer(0)

def main():
    source_geoms = [read_boundary(p) for p in INPUTS]
    outline = clean(unary_union(source_geoms))
    forward = Transformer.from_crs('EPSG:4326', 'EPSG:32634', always_xy=True).transform
    backward = Transformer.from_crs('EPSG:32634', 'EPSG:4326', always_xy=True).transform
    metric_outline = transform(forward, outline)
    sites = [(name, lat, lon, region, *forward(lon, lat)) for name, lat, lon, region in CITIES]
    for name, lat, lon, _, x, y in sites:
        if not outline.covers(Point(lon, lat)):
            raise SystemExit(f'Pin outside map outline: {name}')

    minx, miny, maxx, maxy = metric_outline.bounds
    pad = max(maxx - minx, maxy - miny) * 2
    frame = [(minx-pad, miny-pad), (minx-pad, maxy+pad), (maxx+pad, miny-pad), (maxx+pad, maxy+pad)]
    points = [(s[4], s[5]) for s in sites] + frame
    vor = Voronoi(points)
    features = []
    cells = []
    for index, (name, lat, lon, region, x, y) in enumerate(sites):
        region_indices = vor.regions[vor.point_region[index]]
        if not region_indices or -1 in region_indices:
            raise SystemExit(f'Unbounded Voronoi cell: {name}')
        poly = Polygon([vor.vertices[i] for i in region_indices])
        cell = clean(poly.intersection(metric_outline))
        if cell.is_empty or not cell.covers(Point(x, y)):
            raise SystemExit(f'Invalid territory or pin: {name}')
        cells.append(cell)
        features.append({
            'type': 'Feature',
            'properties': {'cityName': name, 'latitude': lat, 'longitude': lon, 'areaLabel': region, 'displayOrder': index + 1},
            'geometry': mapping(transform(backward, cell)),
        })

    union = unary_union(cells)
    uncovered = metric_outline.difference(union).area / metric_outline.area
    overlap = sum(c.area for c in cells) - union.area
    if uncovered > 0.0001 or overlap / metric_outline.area > 0.0001:
        raise SystemExit(f'Coverage validation failed: uncovered={uncovered:.8%}, overlap={overlap/metric_outline.area:.8%}')
    data = {
        'name': 'APOEN početna mapa',
        'version': 1,
        'createdAt': date.today().isoformat(),
        'source': 'geoBoundaries, gbOpen ADM0; SRB source OpenStreetMap/Wambacher (2017), XKX source OpenStreetMap (2021)',
        'license': 'SRB: ODbL 1.0; XKX: CC BY-SA 2.0; geoBoundaries acknowledgement: CC BY 4.0',
        'attribution': 'Granice: geoBoundaries (www.geoboundaries.org), Serbia (SRB-ADM0-94879208; OpenStreetMap/Wambacher; ODbL 1.0) i Kosovo (XKX-ADM0-92638718; OpenStreetMap; CC BY-SA 2.0). Voronoi teritorije su izmišljene za igru.',
        'outlineGeoJson': {'type': 'FeatureCollection', 'features': [
            {'type': 'Feature', 'properties': {'name': 'Serbia'}, 'geometry': mapping(source_geoms[0])},
            {'type': 'Feature', 'properties': {'name': 'Kosovo'}, 'geometry': mapping(source_geoms[1])},
        ]},
        'territories': {'type': 'FeatureCollection', 'features': features},
        'validation': {'territoryCount': len(cells), 'uncoveredAreaPercent': uncovered * 100, 'overlapAreaPercent': overlap / metric_outline.area * 100, 'projection': 'EPSG:32634'},
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(json.dumps(data['validation'], indent=2))
    print(f'Wrote {OUT} ({OUT.stat().st_size:,} bytes)')

if __name__ == '__main__':
    main()
