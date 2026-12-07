import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import argon2 from 'argon2';
import { Mode, PrismaClient } from '@prisma/client';
import sharp from 'sharp';
import { DEFAULT_DAILY_RULES, tilePermutation } from '../src/server/daily-map';
import { publishDailySet } from '../src/server/content';
import { ensureSeedMap } from '../src/server/seed-map';
import { writePuzzleTiles } from '../src/server/puzzle-tiles';

const db = new PrismaClient();

function belgradeMidnightUtc(year: number, month: number, day = 1) {
  const guess = new Date(Date.UTC(year, month - 1, day));
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Belgrade', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(guess);
  const value = (key: string) => Number(parts.find((part) => part.type === key)?.value);
  const represented = Date.UTC(value('year'), value('month') - 1, value('day'), value('hour'), value('minute'), value('second'));
  return new Date(guess.getTime() - (represented - guess.getTime()));
}

function currentBelgradeDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Belgrade', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const value = (key: string) => parts.find((part) => part.type === key)!.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
}

async function main() {
  const email = (process.env.SEED_ADMIN_EMAIL ?? 'admin@example.test').toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!password) throw new Error('Set SEED_ADMIN_PASSWORD before seeding.');
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  const admin = await db.user.upsert({ where: { email }, create: { email, nickname: 'admin', nicknameKey: 'admin', passwordHash, role: 'ADMIN' }, update: {} });
  const map = await ensureSeedMap(db);

  const categorySlugs = ['geografija', 'sport', 'istorija', 'film-serije', 'muzika', 'nauka', 'automobili', 'opste-znanje'];
  const categories = [];
  for (const slug of categorySlugs) categories.push(await db.category.upsert({ where: { slug }, create: { slug, name: slug.replaceAll('-', ' ') }, update: {} }));

  const [yearText, monthText, dayText] = currentBelgradeDate().split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  let season = await db.season.findUnique({ where: { year_month: { year, month } } });
  if (!season) {
    const bytes = await readFile('public/icons/icon-192.png');
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const asset = await db.mediaAsset.upsert({ where: { sha256 }, create: { sha256, mimeType: 'image/png', bytes: new Uint8Array(bytes), byteSize: bytes.length, widthPx: 192, heightPx: 192, createdBy: admin.id }, update: {} });
    season = await db.season.create({ data: {
      year, month,
      startsAt: belgradeMidnightUtc(year, month),
      endsAt: belgradeMidnightUtc(year, month + 1),
      collectibleTheme: 'Pilot predmet', status: 'DRAFT', createdBy: admin.id,
      tiers: { create: [
        { tierNo: 1, thresholdAmount: 0, tierName: 'Početni nivo', description: 'Osnovni predmet', assetId: asset.id, assetAlt: 'apoen predmet' },
        { tierNo: 2, thresholdAmount: 25000, tierName: 'Napredni nivo', description: 'Unapređeni predmet', assetId: asset.id, assetAlt: 'apoen predmet' },
      ] },
    } });
    season = await db.season.update({ where: { id: season.id }, data: { status: 'PUBLISHED', publishedAt: new Date() } });
  }

  const date = `${year}-${monthText}-${dayText}`;
  const playDate = new Date(`${date}T00:00:00.000Z`);
  let set = await db.dailySet.findUnique({ where: { playDate } });
  if (!set) {
    set = await db.dailySet.create({ data: { seasonId: season.id, playDate, createdBy: admin.id, status: 'DRAFT' } });
    const challenges: { position: number; half: number; mode: Mode; categoryId: string; title: string; prompt: string; publicConfig: object; rewardRules: object; timeLimitSec: number; explanation: string; sourceRefs: object[]; options: { create: { label: string; sortOrder: number; numericValue?: bigint; correctFlag?: boolean; orderRank?: number }[] } }[] = [];
    const add = (position: number, mode: Mode, categoryId: string, title: string, prompt: string, publicConfig: object, rewardRules: object, options: { label: string; sortOrder: number; numericValue?: bigint; correctFlag?: boolean; orderRank?: number }[]) => {
      challenges.push({ position, half: position <= 4 ? 1 : 2, mode, categoryId, title, prompt, publicConfig, rewardRules, timeLimitSec: mode === 'CONFIDENCE' ? 45 : mode === 'HIGH_LOW' ? 75 : 60, explanation: 'Pilot sadržaj za lokalno testiranje.', sourceRefs: [], options: { create: options } });
    };
    const edgeOptions = (values: number[]) => values.map((value, index) => ({ label: `Opcija ${String.fromCharCode(65 + index)}`, sortOrder: index + 1, numericValue: BigInt(value) }));
    for (const position of [1, 5]) add(position, 'EDGE', categories[0].id, 'Na ivici', 'Izaberi dve vrednosti čiji je zbir najbliži 100.', { pickCount: 2, target: '100', unit: 'poena', scale: 1, direction: 'ABSOLUTE' }, { metric: 'PERCENT_BPS', bands: [[0, 5000], [1000, 2000], [5000, 1000], [10000, 500], [20000, 100]], fallback: 0 }, edgeOptions([40, 60, 10, 90]));
    for (const position of [2, 6]) add(position, 'CONFIDENCE', categories[7].id, 'Koliko si siguran?', 'Označi tačne tvrdnje.', { minSelect: 1 }, { metric: 'COUNT', minCountBands: [[0, 0], [3, 200], [5, 500], [6, 1000], [7, 2000], [8, 5000]] }, Array.from({ length: 10 }, (_, index) => ({ label: `Primer tvrdnje ${index + 1}`, sortOrder: index + 1, correctFlag: index < 8 })));
    for (const position of [3, 7]) add(position, 'ORDER', categories[2].id, 'Ne prekidaj niz', 'Poređaj korake po rastućem redosledu.', { direction: 'ASC', criterion: 'Pilot redosled' }, { metric: 'COUNT', minCountBands: [[0, 0], [1, 100], [2, 500], [3, 2000], [4, 5000]] }, ['Prvi', 'Drugi', 'Treći', 'Četvrti'].map((label, index) => ({ label, sortOrder: index + 1, orderRank: index + 1 })));
    for (const position of [4, 8]) add(position, 'HIGH_LOW', categories[5].id, 'Veće ili manje', 'Da li je sledeća vrednost veća ili manja od 50?', { referenceLabel: 'Referenca', referenceValue: '50', unit: 'poena', scale: 1, referenceStrategy: 'FIXED' }, { metric: 'COUNT', minCountBands: [[0, 0], [1, 100], [2, 200], [3, 500], [4, 1000], [5, 2000], [6, 5000]] }, [70, 30, 80, 10, 90, 60].map((value, index) => ({ label: `Korak ${index + 1}`, sortOrder: index + 1, numericValue: BigInt(value) })));

  }

  const canSeedDraft = set.status === 'DRAFT' && await db.attempt.count({ where: { challenge: { dailySetId: set.id } } }) === 0 && await db.dailyPuzzleGuess.count({ where: { dailySetId: set.id } }) === 0;
  const hasMapSetup = Boolean(set.mapVersionId && await db.dailyPuzzle.findUnique({ where: { dailySetId: set.id } }));
  if (canSeedDraft && !hasMapSetup) {
    const challenges = await db.challenge.findMany({ where: { dailySetId: set.id }, select: { id: true, position: true } });
    if (challenges.length !== 8) throw new Error('Demo set must contain eight challenges before publishing.');
    await db.$transaction(async (tx) => {
      await tx.dailySet.update({ where: { id: set!.id }, data: { mapVersionId: map.id, rulesSnapshot: DEFAULT_DAILY_RULES } });
      const existingAssignments = await tx.dailyTerritoryChallenge.count({ where: { dailySetId: set!.id } });
      if (!existingAssignments) await tx.dailyTerritoryChallenge.createMany({ data: challenges.map((challenge) => {
        const territory = map.territories.find((item) => item.displayOrder === challenge.position)!;
        return { dailySetId: set!.id, challengeId: challenge.id, territoryId: territory.id };
      }) });
      const iconBytes = await readFile('public/icons/icon-192.png');
      const converted = await sharp(iconBytes).webp({ quality: 78 }).toBuffer();
      const metadata = await sharp(converted).metadata();
      const puzzleSha = createHash('sha256').update(converted).digest('hex');
      const puzzleAsset = await tx.mediaAsset.upsert({ where: { sha256: puzzleSha }, create: { sha256: puzzleSha, mimeType: 'image/webp', bytes: new Uint8Array(converted), byteSize: converted.length, widthPx: metadata.width!, heightPx: metadata.height!, createdBy: admin.id }, update: {} });
      const puzzle = await tx.dailyPuzzle.create({ data: { dailySetId: set!.id, assetId: puzzleAsset.id, answer: 'Apoen', explanation: 'Pilot zagonetka za lokalni razvoj.', acceptedAnswers: ['Apoen', 'Apoen dinar'], tileRows: 8, tileColumns: 10, revealOrder: tilePermutation(80, undefined, set!.id) } });
      const tileCount = await writePuzzleTiles(tx, puzzle.id, puzzleAsset.bytes, 8, 10);
      if (tileCount !== 80) throw new Error('Seed puzzle tile generation failed.');
    }, { isolationLevel: 'Serializable' });
  }
  if (canSeedDraft) {
    const published = await publishDailySet(set.id, admin.id);
    if (!published.set || published.errors.length) throw new Error(`Seed demo set invalid: ${published.errors.join('; ')}`);
  }

  console.log(`Seed ready: admin ${email}, ${year}-${month}, ${date}`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
