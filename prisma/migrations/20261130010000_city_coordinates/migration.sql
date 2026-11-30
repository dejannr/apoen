CREATE TYPE "CityCoordinateKind" AS ENUM ('SETTLEMENT', 'MUNICIPAL_CENTER', 'ADMINISTRATIVE_AREA');

CREATE TABLE "cities" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "name_key" TEXT NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "coordinate_kind" "CityCoordinateKind" NOT NULL,
    "coordinate_source" TEXT NOT NULL DEFAULT 'GeoNames',
    "coordinate_source_id" INTEGER,
    "coordinate_source_name" TEXT,
    "coordinate_feature_code" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "cities_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cities_latitude_range_check" CHECK ("latitude" >= -90 AND "latitude" <= 90),
    CONSTRAINT "cities_longitude_range_check" CHECK ("longitude" >= -180 AND "longitude" <= 180)
);

CREATE UNIQUE INDEX "cities_name_key_key" ON "cities"("name_key");
CREATE INDEX "cities_name_idx" ON "cities"("name");
