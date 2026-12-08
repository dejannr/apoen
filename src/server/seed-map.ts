import { readFile } from 'node:fs/promises';
import type { PrismaClient } from '@prisma/client';

type MapFeature = {
  properties: { cityName: string; latitude: number; longitude: number; areaLabel: string; displayOrder: number };
  geometry: unknown;
};
type MapPackage = {
  name: string;
  version: number;
  outlineGeoJson: unknown;
  source: string;
  license: string;
  attribution: string;
  territories: { features: MapFeature[] };
};

export async function ensureSeedMap(db: PrismaClient) {
  const data = JSON.parse(await readFile(new URL('../../prisma/data/map-v4.json', import.meta.url), 'utf8')) as MapPackage;
  const existing = await db.mapVersion.findUnique({ where: { name_version: { name: data.name, version: data.version } }, include: { territories: true } });
  if (existing) {
    if (existing.territories.length !== 8) throw new Error('Seed map version is incomplete and immutable.');
    return existing;
  }
  return db.mapVersion.create({ data: {
    name: data.name,
    version: data.version,
    outlineGeoJson: data.outlineGeoJson as object,
    source: data.source,
    license: data.license,
    attribution: data.attribution,
    status: 'PUBLISHED',
    territories: { create: data.territories.features.map(({ properties, geometry }) => ({
      cityName: properties.cityName,
      areaLabel: properties.areaLabel,
      latitude: properties.latitude,
      longitude: properties.longitude,
      displayOrder: properties.displayOrder,
      geometry: geometry as object,
    })) },
  }, include: { territories: true } });
}
