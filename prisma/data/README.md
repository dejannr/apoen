# Apoen city coordinates

`cities.json` contains the app's 199 city/municipality choices, including Serbian-script place names transliterated to Serbian Latin and Kosovo and Metohija entries.

Names follow the Statistical Office of the Republic of Serbia's current city/municipality register: <https://www.stat.gov.rs/media/412350/sifarnikgradovi-opstine-tekucestanje.xlsx>.

Coordinates are WGS 84 decimal degrees from the GeoNames Gazetteer country extracts for Serbia (`RS`) and Kosovo (`XK`), downloaded 2026-11-30. GeoNames data is licensed under CC BY 4.0: <https://creativecommons.org/licenses/by/4.0/>. The source record ID, source name, and feature code are retained per row. `coordinateKind` identifies whether the point is a settlement, a municipal center, or an administrative area point. For the Gora municipality the point is the seat at Dragash; for some city municipalities the source provides an administrative-area point rather than a separate settlement point.

Repopulate or refresh the local database with `npm run db:seed:cities` after applying migrations with `npm run db:deploy`.

## Dnevna mapa v1

`map-v1.json` is the immutable game map used by the daily quiz. Its outer outline
is the union of Serbia's and Kosovo's geoBoundaries ADM0 polygons; the eight
game territories were produced by clipping a Voronoi partition to that outline
in UTM 34N and returning WGS 84 GeoJSON. This generation step validated all eight
pins, complete coverage, and the absence of interior overlap.

Sources downloaded 2026-12-06:

- Serbia, `SRB-ADM0-94879208`, represented year 2017, source OpenStreetMap /
  Wambacher, dataset license ODbL 1.0:
  <https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/SRB/ADM0/geoBoundaries-SRB-ADM0_simplified.geojson>
- Kosovo, `XKX-ADM0-92638718`, represented year 2021, source OpenStreetMap,
  dataset license CC BY-SA 2.0:
  <https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/XKX/ADM0/geoBoundaries-XKX-ADM0_simplified.geojson>
- geoBoundaries metadata and web attribution requirements:
  <https://www.geoboundaries.org/api>

The source polygons preserve their own attribution and treatment of the Kosovo
boundary. Game cells are fictional and do not represent administrative borders
or ownership. To regenerate, download those two files to `/tmp/apoen-srb.geojson`
and `/tmp/apoen-xkx.geojson`, install `shapely`, `pyproj` and `scipy` in Python,
then run `python3 scripts/generate-map-territories.py`. This immutable version uses
fictional Voronoi game regions and is retained for old daily quizzes.

## Dnevna mapa v2

`map-v2.json` replaces the straight Voronoi cuts with groups of real adjacent
administrative districts. Its eight regions contain all 25 Serbian and 7 Kosovo
ADM1 districts, preserve the existing city pins and order, and have complete
coverage with no overlap. Kosovo is kept as its own game territory where the
two source datasets disagree slightly along the boundary. The generator verifies
each pin, region connectivity, full coverage, and overlap before writing the map.

The downloaded source snapshots are stored in `sources/`:

- Serbia, `SRB-ADM1-41074048`, 25 districts, OpenStreetMap / Wambacher (2017),
  Open Data Commons Open Database License 1.0:
  <https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/SRB/ADM1/geoBoundaries-SRB-ADM1.geojson>
- Kosovo, `XKX-ADM1-2360587`, 7 districts, OpenStreetMap / osm-boundaries.com
  (2021), Creative Commons Attribution-ShareAlike 2.0:
  <https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/XKX/ADM1/geoBoundaries-XKX-ADM1.geojson>
- geoBoundaries metadata and attribution requirements:
  <https://www.geoboundaries.org/api>

The grouped game regions are fictional play areas based on district borders; they
do not make claims about ownership. To regenerate `map-v2.json`, install
`shapely` and `pyproj`, then run `python3 scripts/generate-map-territories-v2.py`.
Seed the immutable map version in a local database with `npm run db:seed:map`
after `npm run db:deploy`.

## Dnevna mapa v3

`map-v3.json` keeps the same eight district-based game regions as v2 and fills
interior holes in the source polygons. Those holes appeared as empty cuts inside
the Beograd territory. The territory outlines remain connected and preserve the
district-based exterior and shared borders. The generator verifies zero holes,
complete coverage, and no overlap. Regenerate with
`python3 scripts/generate-map-territories-v3.py`; seed the immutable version with
`npm run db:seed:map`.

## Dnevna mapa v4

`map-v4.json` keeps the v3 geometry cleanup and assigns the South Banat District
to Novi Sad's game territory. This puts the main Danube boundary between the
Vojvodina and Belgrade game areas instead of showing the river as a dark seam
inside Belgrade's territory. All city pins, district-based boundaries, and the
eight challenge positions remain unchanged. Regenerate with
`python3 scripts/generate-map-territories-v4.py` and seed with
`npm run db:seed:map`.
