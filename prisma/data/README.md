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
then run `python3 scripts/generate-map-territories.py`. Seed the immutable version
in a local database with `npx tsx scripts/seed-map.ts` after `npm run db:deploy`.
