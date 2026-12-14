import 'dotenv/config';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import sharp from 'sharp';
import { PrismaClient } from '@prisma/client';
import { DEFAULT_DAILY_RULES, tilePermutation } from '../src/server/daily-map';
import { publishDailySet } from '../src/server/content';
import { writePuzzleTiles } from '../src/server/puzzle-tiles';

const db = new PrismaClient();

function arg(name: string) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main() {
  const sourceDate = arg('--source');
  const playDate = arg('--date');
  if (!sourceDate || !playDate || !/^\d{4}-\d{2}-\d{2}$/.test(sourceDate) || !/^\d{4}-\d{2}-\d{2}$/.test(playDate)) {
    throw new Error('Usage: tsx scripts/prepare-daily-map.ts --source YYYY-MM-DD --date YYYY-MM-DD');
  }
  const source = await db.dailySet.findUnique({
    where: { playDate: new Date(`${sourceDate}T00:00:00.000Z`) },
    include: { challenges: { orderBy: { position: 'asc' }, include: { options: { orderBy: { sortOrder: 'asc' } } } }, puzzle: { include: { asset: true } } },
  });
  if (!source || source.challenges.length !== 8) throw new Error('SOURCE_SET_INCOMPLETE');
  const sourcePuzzle = source.puzzle;
  if (!sourcePuzzle) throw new Error('SOURCE_SET_INCOMPLETE');

  const target = await db.dailySet.findUnique({ where: { playDate: new Date(`${playDate}T00:00:00.000Z`) } });
  if (!target || target.status !== 'DRAFT') throw new Error('TARGET_MUST_BE_AN_EXISTING_DRAFT');
  const admin = await db.user.findFirst({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } });
  if (!admin) throw new Error('ACTIVE_ADMIN_REQUIRED');
  const map = await db.mapVersion.findFirst({ where: { status: 'PUBLISHED' }, include: { territories: { orderBy: { displayOrder: 'asc' } } }, orderBy: { version: 'desc' } });
  if (!map || map.territories.length !== 8) throw new Error('PUBLISHED_EIGHT_CITY_MAP_REQUIRED');
  const categoryIds = [...new Set(source.challenges.map((challenge) => challenge.categoryId))];
  const activeCategories = await db.category.count({ where: { id: { in: categoryIds }, isActive: true } });
  if (activeCategories !== categoryIds.length) throw new Error('SOURCE_HAS_INACTIVE_CATEGORIES');

  const result = await db.$transaction(async (tx) => {
    if (await tx.attempt.count({ where: { challenge: { dailySetId: target.id } } }) || await tx.dailyPuzzleGuess.count({ where: { dailySetId: target.id } })) {
      throw new Error('TARGET_ALREADY_PLAYED');
    }
    if (await tx.dailySet.findUniqueOrThrow({ where: { id: target.id }, select: { status: true } }).then((row) => row.status !== 'DRAFT')) {
      throw new Error('TARGET_MUST_BE_AN_EXISTING_DRAFT');
    }

    await tx.dailyTerritoryChallenge.deleteMany({ where: { dailySetId: target.id } });
    await tx.challengeOption.deleteMany({ where: { challenge: { dailySetId: target.id } } });
    await tx.challenge.deleteMany({ where: { dailySetId: target.id } });
    const oldPuzzle = await tx.dailyPuzzle.findUnique({ where: { dailySetId: target.id } });
    if (oldPuzzle) {
      await tx.dailyPuzzleTile.deleteMany({ where: { puzzleId: oldPuzzle.id } });
      await tx.dailyPuzzle.delete({ where: { id: oldPuzzle.id } });
    }
    await tx.dailySet.update({ where: { id: target.id }, data: { mapVersionId: map.id, rulesSnapshot: DEFAULT_DAILY_RULES as unknown as Prisma.InputJsonValue } });

    const challenges = [];
    for (const original of source.challenges) {
      const copy = await tx.challenge.create({
        data: {
          dailySetId: target.id,
          seasonId: target.seasonId,
          position: original.position,
          half: original.half,
          mode: original.mode,
          categoryId: original.categoryId,
          title: original.title,
          prompt: original.prompt,
          publicConfig: original.publicConfig as Prisma.InputJsonValue,
          rewardRules: original.rewardRules as Prisma.InputJsonValue,
          timeLimitSec: original.timeLimitSec,
          explanation: original.explanation,
          sourceRefs: original.sourceRefs as Prisma.InputJsonValue,
          options: { create: original.options.map((option) => ({ label: option.label, sortOrder: option.sortOrder, numericValue: option.numericValue, correctFlag: option.correctFlag, orderRank: option.orderRank })) },
        },
        select: { id: true, position: true },
      });
      challenges.push(copy);
    }

    const sourceBytes = Buffer.from(sourcePuzzle.asset.bytes);
    const image = sharp(sourceBytes, { limitInputPixels: 4096 * 4096 }).rotate();
    const metadata = await image.metadata();
    if (!metadata.width || !metadata.height) throw new Error('SOURCE_IMAGE_INVALID');
    const webp = await image.webp({ quality: 78 }).toBuffer();
    if (webp.length > 5 * 1024 * 1024) throw new Error('SOURCE_IMAGE_TOO_LARGE');
    const sha256 = createHash('sha256').update(webp).digest('hex');
    const asset = await tx.mediaAsset.upsert({
      where: { sha256 },
      create: { sha256, mimeType: 'image/webp', bytes: new Uint8Array(webp), byteSize: webp.length, widthPx: metadata.width, heightPx: metadata.height, createdBy: admin.id },
      update: {},
      select: { id: true, bytes: true },
    });
    if (await tx.collectibleTier.count({ where: { assetId: asset.id } })) throw new Error('MYSTERY_IMAGE_MUST_BE_PRIVATE');
    const puzzle = await tx.dailyPuzzle.create({
      data: {
        dailySetId: target.id,
        assetId: asset.id,
        answer: sourcePuzzle.answer,
        explanation: sourcePuzzle.explanation,
        acceptedAnswers: sourcePuzzle.acceptedAnswers as Prisma.InputJsonValue,
        tileRows: 8,
        tileColumns: 10,
        revealOrder: tilePermutation(80, undefined, target.id),
      },
      select: { id: true },
    });
    const tileCount = await writePuzzleTiles(tx, puzzle.id, asset.bytes, 8, 10);
    if (tileCount !== 80) throw new Error('TILE_GENERATION_FAILED');

    for (const challenge of challenges) {
      const territory = map.territories.find((item) => item.displayOrder === challenge.position);
      if (!territory) throw new Error(`MISSING_TERRITORY_FOR_POSITION_${challenge.position}`);
      await tx.dailyTerritoryChallenge.create({ data: { dailySetId: target.id, challengeId: challenge.id, territoryId: territory.id } });
    }
    await tx.adminAudit.create({ data: { actorId: admin.id, action: 'EDIT', entityType: 'DAILY_SET', entityId: target.id, details: { clonedFrom: source.id, sourceDate, playDate, mapVersionId: map.id, tileCount } } });
    return { dailySetId: target.id, challengeCount: challenges.length, tileCount, mapVersion: map.version, answer: sourcePuzzle.answer };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60_000 });

  const published = await publishDailySet(result.dailySetId, admin.id);
  if (!published.set || published.errors.length) throw new Error(`PUBLISH_VALIDATION_FAILED: ${published.errors.join('; ')}`);
  console.log(JSON.stringify({ ...result, status: published.set.status, publishedAt: published.set.publishedAt?.toISOString() }));
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
