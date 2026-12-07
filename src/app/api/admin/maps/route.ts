import { NextResponse } from 'next/server';
import { area, booleanPointInPolygon, booleanValid, difference, featureCollection, point, union } from '@turf/turf';
import type { Feature, MultiPolygon, Polygon } from 'geojson';
import { z } from 'zod';
import { adminIdentity } from '@/server/admin';
import { db } from '@/server/db';
import { sameOrigin } from '@/server/http';

const polygon = z.object({ type: z.enum(['Polygon','MultiPolygon']), coordinates: z.array(z.any()).min(1) });
const schema = z.object({
  name: z.string().trim().min(3).max(80), version: z.number().int().positive(),
  outlineGeoJson: z.object({ type: z.literal('FeatureCollection'), features: z.array(z.object({ type: z.literal('Feature'), geometry: polygon, properties: z.record(z.string(), z.unknown()).optional() })).min(1).max(20) }),
  source: z.string().trim().min(5).max(500), license: z.string().trim().min(3).max(300), attribution: z.string().trim().min(10).max(600),
  territories: z.array(z.object({ cityName: z.string().trim().min(2).max(80), areaLabel: z.string().trim().min(2).max(120), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), geometry: polygon, displayOrder: z.number().int().positive() })).length(8),
});

export async function GET() {
  const actor = await adminIdentity();
  if ('error' in actor) return NextResponse.json({ error: actor.error }, { status: actor.error === 'UNAUTHENTICATED' ? 401 : 403 });
  const versions = await db.mapVersion.findMany({ orderBy: { version: 'desc' }, include: { territories: { orderBy: { displayOrder: 'asc' } } } });
  return NextResponse.json(versions, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'INVALID_ORIGIN' }, { status: 403 });
  const actor = await adminIdentity();
  if ('error' in actor) return NextResponse.json({ error: actor.error }, { status: actor.error === 'UNAUTHENTICATED' ? 401 : 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_MAP_PACKAGE', details: parsed.error.flatten() }, { status: 400 });
  const map = parsed.data;
  const names = new Set(map.territories.map((territory) => territory.cityName.normalize('NFC').toLocaleLowerCase('sr')));
  if (names.size !== 8 || !names.has('ub') || new Set(map.territories.map((territory) => territory.displayOrder)).size !== 8 || map.territories.some((territory) => territory.displayOrder > 8)) return NextResponse.json({ error: 'MAP_REQUIRES_EIGHT_UNIQUE_CITIES_AND_UB' }, { status: 422 });
  const features = map.territories.map((territory) => ({ type: 'Feature' as const, properties: { cityName: territory.cityName }, geometry: territory.geometry as Polygon|MultiPolygon }));
  const outlines = map.outlineGeoJson.features as unknown as Feature<Polygon|MultiPolygon>[];
  if ([...features, ...outlines].some((feature) => !booleanValid(feature as Feature<Polygon|MultiPolygon>))) return NextResponse.json({ error: 'INVALID_GEOMETRY' }, { status: 422 });
  if (map.territories.some((territory, index) => !booleanPointInPolygon(point([territory.longitude, territory.latitude]), features[index]))) return NextResponse.json({ error: 'PIN_OUTSIDE_TERRITORY' }, { status: 422 });
  try {
    const unionCells = union(featureCollection(features)) as Feature<Polygon|MultiPolygon>|null;
    const unionOutline = union(featureCollection(outlines)) as Feature<Polygon|MultiPolygon>|null;
    if (!unionCells || !unionOutline) return NextResponse.json({ error: 'INVALID_GEOMETRY' }, { status: 422 });
    const cellArea = features.reduce((sum, feature) => sum + area(feature as Feature<Polygon|MultiPolygon>), 0);
    const unionArea = area(unionCells);
    const outlineArea = area(unionOutline);
    const uncovered = difference(featureCollection([unionOutline, unionCells]));
    const excess = difference(featureCollection([unionCells, unionOutline]));
    const coverageError = (area(uncovered ?? unionOutline) + area(excess ?? unionCells)) / outlineArea;
    const overlap = Math.max(0, cellArea - unionArea) / outlineArea;
    if (coverageError > 0.0001 || overlap > 0.0001) return NextResponse.json({ error: 'TERRITORIES_DO_NOT_COVER_OUTLINE', details: { uncoveredAndExcessPercent: coverageError * 100, overlapPercent: overlap * 100 } }, { status: 422 });
    const version = await db.mapVersion.create({ data: {
      name: map.name, version: map.version, outlineGeoJson: map.outlineGeoJson as object,
      source: map.source, license: map.license, attribution: map.attribution, status: 'PUBLISHED',
      territories: { create: map.territories.map(({ geometry, ...territory }) => ({ ...territory, geometry: geometry as object })) },
    }, include: { territories: true } });
    await db.adminAudit.create({ data: { actorId: actor.user.id, action: 'CREATE', entityType: 'MAP_VERSION', entityId: version.id, details: { version: version.version, territoryCount: 8, coverageErrorPercent: coverageError * 100, overlapPercent: overlap * 100 } } });
    return NextResponse.json(version, { status: 201 });
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') return NextResponse.json({ error: 'MAP_VERSION_ALREADY_EXISTS' }, { status: 409 });
    return NextResponse.json({ error: 'MAP_VALIDATION_FAILED' }, { status: 422 });
  }
}
