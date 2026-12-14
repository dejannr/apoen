import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { area, booleanPointInPolygon, difference, featureCollection, point, union } from '@turf/turf';
import type { Feature, MultiPolygon, Polygon } from 'geojson';
import { answerKey, dailyRules, DEFAULT_DAILY_RULES, hasDayClosed, mysteryBonusForCompleted, revealedTileCount, splitIntoBanknotes, tilePermutation } from '../../src/server/daily-map';

describe('daily map gameplay rules', () => {
  it('uses a 2x daily joker by default', () => {
    expect(DEFAULT_DAILY_RULES.jokerMultiplier).toBe(2);
    expect(dailyRules({ jokerMultiplier: 3 }).jokerMultiplier).toBe(2);
  });

  it('normalizes Serbian Latin and Cyrillic guesses consistently', () => {
    expect(answerKey('Priština')).toBe(answerKey('Приштина'));
    expect(answerKey('Đerdap')).toBe(answerKey('Ђердап'));
    expect(answerKey('  NOVI—Sad ')).toBe('novi sad');
  });

  it('reveals tiles proportionally to base earnings and never exceeds the image', () => {
    expect(revealedTileCount(0, 40_000, 80)).toBe(0);
    expect(revealedTileCount(499, 40_000, 80)).toBe(0);
    expect(revealedTileCount(500, 40_000, 80)).toBe(1);
    expect(revealedTileCount(20_000, 40_000, 80)).toBe(40);
    expect(revealedTileCount(40_000, 40_000, 80)).toBe(80);
    expect(revealedTileCount(50_000, 40_000, 80)).toBe(80);
  });

  it('creates a repeatable, complete tile permutation', () => {
    const order = tilePermutation(80, undefined, 'test-set');
    expect(order).toEqual(tilePermutation(80, undefined, 'test-set'));
    expect(new Set(order).size).toBe(80);
    expect(Math.min(...order)).toBe(0);
    expect(Math.max(...order)).toBe(79);
  });

  it('splits awards into supported Serbian banknote denominations', () => {
    const notes = splitIntoBanknotes(17_500);
    expect(notes.reduce((sum, note) => sum + note, 0)).toBe(17_500);
    expect(notes).toEqual([5_000, 5_000, 5_000, 2_000, 500]);
    expect(() => splitIntoBanknotes(1)).toThrow('INVALID_AWARD_AMOUNT');
  });

  it('selects the bonus for each completed challenge count', () => {
    const ladder = [20_000, 17_500, 15_000, 12_500, 10_000, 7_500, 5_000, 2_500];
    expect(Array.from({ length: 8 }, (_, index) => mysteryBonusForCompleted(index + 1, ladder))).toEqual(ladder);
    expect(mysteryBonusForCompleted(9, ladder)).toBe(2_500);
  });

  it('closes a day only after its date, never before it starts', () => {
    expect(hasDayClosed('2026-12-06', '2026-12-07')).toBe(true);
    expect(hasDayClosed('2026-12-07', '2026-12-07')).toBe(false);
    expect(hasDayClosed('2026-12-08', '2026-12-07')).toBe(false);
  });
});

describe('map-v1 data package', () => {
  it('contains eight distinct city territories including Ub and source attribution', () => {
    const source = JSON.parse(readFileSync('prisma/data/map-v1.json', 'utf8')) as {
      attribution: string;
      territories: { features: { properties: { cityName: string }; geometry: { type: string } }[] };
      validation: { territoryCount: number; uncoveredAreaPercent: number; overlapAreaPercent: number; projection: string };
    };
    const cities = source.territories.features.map((feature) => feature.properties.cityName);
    expect(cities).toHaveLength(8);
    expect(new Set(cities).size).toBe(8);
    expect(cities).toContain('Ub');
    expect(source.attribution).toContain('geoBoundaries');
    expect(source.attribution).toContain('OpenStreetMap');
    expect(source.territories.features.every((feature) => ['Polygon', 'MultiPolygon'].includes(feature.geometry.type))).toBe(true);
    expect(source.validation.territoryCount).toBe(8);
    expect(source.validation.uncoveredAreaPercent).toBeLessThan(0.01);
    expect(source.validation.overlapAreaPercent).toBeLessThan(0.01);
    expect(source.validation.projection).toBe('EPSG:32634');
  });

  it('keeps every city pin inside its territory and covers the attributed outline', () => {
    type MapFeature = Feature<Polygon | MultiPolygon, { cityName?: string; latitude?: number; longitude?: number }>;
    const source = JSON.parse(readFileSync('prisma/data/map-v1.json', 'utf8')) as {
      outlineGeoJson: { features: Feature<Polygon | MultiPolygon>[] };
      territories: { features: MapFeature[] };
    };
    const cells = source.territories.features;
    const outline = union(featureCollection(source.outlineGeoJson.features));
    const cellUnion = union(featureCollection(cells));
    expect(outline).not.toBeNull();
    expect(cellUnion).not.toBeNull();
    expect(cells.every((cell) => booleanPointInPolygon(point([cell.properties.longitude!, cell.properties.latitude!]), cell))).toBe(true);
    const missing = difference(featureCollection([outline!, cellUnion! ]));
    const outside = difference(featureCollection([cellUnion!, outline! ]));
    const uncoveredPercent = area(missing ?? outline!) / area(outline!);
    const excessPercent = area(outside ?? cellUnion!) / area(outline!);
    const overlapPercent = Math.max(0, cells.reduce((sum, cell) => sum + area(cell), 0) - area(cellUnion!)) / area(outline!);
    expect(uncoveredPercent + excessPercent).toBeLessThan(0.0001);
    expect(overlapPercent).toBeLessThan(0.0001);
  });
});
