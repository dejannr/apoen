import 'dotenv/config';
import { CityCoordinateKind, Prisma, PrismaClient } from '@prisma/client';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { cityKey } from '../src/domain/city';

const db = new PrismaClient();

type CitySeed = {
  name: string;
  nameKey: string;
  latitude: number;
  longitude: number;
  coordinateKind: CityCoordinateKind;
  coordinateSource: string;
  coordinateSourceId: number;
  coordinateSourceName: string;
  coordinateFeatureCode: string;
};

async function main() {
  const cities = JSON.parse(await readFile(resolve(process.cwd(), 'prisma/data/cities.json'), 'utf8')) as CitySeed[];
  if (!cities.length || cities.length !== new Set(cities.map((city) => city.nameKey)).size) {
    throw new Error('City seed data is empty or contains duplicate keys.');
  }
  for (const city of cities) {
    if (cityKey(city.name) !== city.nameKey || !Number.isFinite(city.latitude) || !Number.isFinite(city.longitude)
      || city.latitude < -90 || city.latitude > 90 || city.longitude < -180 || city.longitude > 180) {
      throw new Error(`Invalid city coordinate row: ${city.name}`);
    }
  }

  await db.$transaction(cities.map((city) => db.city.upsert({
    where: { nameKey: city.nameKey },
    create: {
      ...city,
      latitude: new Prisma.Decimal(city.latitude),
      longitude: new Prisma.Decimal(city.longitude),
    },
    update: {
      name: city.name,
      latitude: new Prisma.Decimal(city.latitude),
      longitude: new Prisma.Decimal(city.longitude),
      coordinateKind: city.coordinateKind,
      coordinateSource: city.coordinateSource,
      coordinateSourceId: city.coordinateSourceId,
      coordinateSourceName: city.coordinateSourceName,
      coordinateFeatureCode: city.coordinateFeatureCode,
    },
  })));

  console.log(`Seeded ${cities.length} city coordinate records.`);
}

main().catch((error) => {
  console.error('City seed failed', error);
  process.exitCode = 1;
}).finally(() => db.$disconnect());
