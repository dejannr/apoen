# Apoen city coordinates

`cities.json` contains the app's 199 city/municipality choices, including Serbian-script place names transliterated to Serbian Latin and Kosovo and Metohija entries.

Names follow the Statistical Office of the Republic of Serbia's current city/municipality register: <https://www.stat.gov.rs/media/412350/sifarnikgradovi-opstine-tekucestanje.xlsx>.

Coordinates are WGS 84 decimal degrees from the GeoNames Gazetteer country extracts for Serbia (`RS`) and Kosovo (`XK`), downloaded 2026-11-30. GeoNames data is licensed under CC BY 4.0: <https://creativecommons.org/licenses/by/4.0/>. The source record ID, source name, and feature code are retained per row. `coordinateKind` identifies whether the point is a settlement, a municipal center, or an administrative area point. For the Gora municipality the point is the seat at Dragash; for some city municipalities the source provides an administrative-area point rather than a separate settlement point.

Repopulate or refresh the local database with `npm run db:seed:cities` after applying migrations with `npm run db:deploy`.
