import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { adminIdentity } from '@/server/admin';
import { sameOrigin } from '@/server/http';
import { belgradeDate, belgradeMidnightUtc, isFutureBelgradeDate } from '@/server/calendar';
import { validateChallengeContent } from '@/domain/content-validation';
import { validateSeason } from '@/server/content';
import { writePuzzleTiles } from '@/server/puzzle-tiles';
import { tilePermutation } from '@/server/daily-map';

export const runtime = 'nodejs';

const challengeSchema = z.object({
  position: z.number().int().min(1).max(8),
  mode: z.enum(['EDGE', 'CONFIDENCE', 'ORDER', 'HIGH_LOW']),
  categoryId: z.string().uuid(),
  prompt: z.string().trim().min(3).max(3000),
  title: z.string().trim().max(200).optional(),
  target: z.string().optional(),
  unit: z.string().trim().max(40).optional(),
  referenceLabel: z.string().trim().max(100).optional(),
  referenceValue: z.string().optional(),
  scale: z.number().int().min(0).max(9).default(0),
  pickCount: z.number().int().min(1).max(12).default(2),
  minSelect: z.number().int().min(1).max(12).default(1),
  options: z.array(z.object({ label: z.string().trim().min(1).max(300), value: z.string().optional(), correct: z.boolean().optional() })).min(2).max(12),
});

const packageSchema = z.object({
  setId: z.string().uuid().optional(),
  playDate: z.string().date(),
  puzzleAnswer: z.string().trim().min(2).max(80).optional(),
  puzzleExplanation: z.string().trim().max(500).default(''),
  puzzleTileRows: z.number().int().min(1).max(20).default(8),
  puzzleTileColumns: z.number().int().min(1).max(20).default(10),
  acceptedAnswers: z.array(z.string().trim().min(1).max(160)).max(30).default([]),
  questions: z.array(challengeSchema).max(8).default([]),
});

function questionData(q: z.infer<typeof challengeSchema>) {
  let publicConfig: Record<string, unknown>;
  let rewardRules: Record<string, unknown>;
  let options: { label: string; sortOrder: number; numericValue?: string; correctFlag?: boolean; orderRank?: number }[];
  if (q.mode === 'EDGE') {
    publicConfig = { pickCount: q.pickCount, target: q.target ?? '', unit: q.unit || '', scale: q.scale, direction: 'ABSOLUTE' };
    rewardRules = { metric: 'PERCENT_BPS', bands: [[0, 5000], [1000, 2000], [5000, 1000], [10000, 500], [20000, 100]], fallback: 0 };
    options = q.options.map((o, i) => ({ label: o.label, sortOrder: i + 1, numericValue: o.value }));
  } else if (q.mode === 'CONFIDENCE') {
    publicConfig = { minSelect: q.minSelect };
    rewardRules = { metric: 'COUNT', minCountBands: [[0, 0], [3, 200], [5, 500], [6, 1000], [7, 2000], [8, 5000]] };
    options = q.options.map((o, i) => ({ label: o.label, sortOrder: i + 1, correctFlag: o.correct }));
  } else if (q.mode === 'ORDER') {
    publicConfig = { direction: 'ASC', criterion: q.unit || 'Redosled' };
    rewardRules = { metric: 'COUNT', minCountBands: [[0, 0], [1, 100], [2, 500], [3, 2000], [4, 5000]] };
    options = q.options.map((o, i) => ({ label: o.label, sortOrder: i + 1, orderRank: i + 1 }));
  } else {
    publicConfig = { referenceLabel: q.referenceLabel || 'Referenca', referenceValue: q.referenceValue ?? '', unit: q.unit || '', scale: q.scale, referenceStrategy: 'FIXED' };
    rewardRules = { metric: 'COUNT', minCountBands: [[0, 0], [1, 100], [2, 200], [3, 500], [4, 1000], [5, 2000], [6, 5000]] };
    options = q.options.map((o, i) => ({ label: o.label, sortOrder: i + 1, numericValue: o.value }));
  }
  return {
    position: q.position,
    half: q.position <= 4 ? 1 : 2,
    mode: q.mode,
    title: q.title?.trim() || ({ EDGE: 'Na ivici', CONFIDENCE: 'Koliko si siguran?', ORDER: 'Ne prekidaj niz', HIGH_LOW: 'Veće ili manje' } as const)[q.mode],
    prompt: q.prompt,
    categoryId: q.categoryId,
    publicConfig,
    rewardRules,
    timeLimitSec: ({ EDGE: 120, CONFIDENCE: 90, ORDER: 120, HIGH_LOW: 150 } as const)[q.mode],
    explanation: '',
    sourceRefs: [] as Prisma.InputJsonValue[],
    options,
  };
}

async function savePackage(request: Request, updating: boolean) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'INVALID_ORIGIN' }, { status: 403 });
  const actor = await adminIdentity();
  if ('error' in actor) return NextResponse.json({ error: actor.error }, { status: actor.error === 'UNAUTHENTICATED' ? 401 : 403 });

  const form = await request.formData().catch(() => null);
  const file = form?.get('image');
  const raw = form?.get('package');
  if ((file !== null && !(file instanceof File)) || (file instanceof File && file.size > 5 * 1024 * 1024) || typeof raw !== 'string') return NextResponse.json({ error: 'INVALID_PACKAGE' }, { status: 400 });
  let decoded: unknown;
  try { decoded = JSON.parse(raw); } catch { return NextResponse.json({ error: 'INVALID_PACKAGE' }, { status: 400 }); }
  const parsed = packageSchema.safeParse(decoded);
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_PACKAGE', details: parsed.error.flatten() }, { status: 400 });
  if (updating !== Boolean(parsed.data.setId)) return NextResponse.json({ error: 'INVALID_PACKAGE' }, { status: 400 });
  if (parsed.data.playDate < belgradeDate()) return NextResponse.json({ error: 'PAST_DATES_NOT_EDITABLE' }, { status: 422 });
  const existing = parsed.data.setId ? await db.dailySet.findUnique({ where: { id: parsed.data.setId }, include: { puzzle: true } }) : null;
  if (updating && (!existing || existing.status !== 'DRAFT' || existing.playDate.toISOString().slice(0, 10) < belgradeDate() || existing.playDate.toISOString().slice(0, 10) !== parsed.data.playDate)) return NextResponse.json({ error: 'ONLY_UNPLAYED_DRAFTS_CAN_BE_EDITED' }, { status: 409 });
  if (updating && (await db.attempt.count({ where: { challenge: { dailySetId: existing!.id } } }) || await db.dailyPuzzleGuess.count({ where: { dailySetId: existing!.id } }))) return NextResponse.json({ error: 'SET_ALREADY_PLAYED' }, { status: 409 });
  if (new Set(parsed.data.questions.map((q) => q.position)).size !== parsed.data.questions.length) return NextResponse.json({ error: 'DUPLICATE_QUESTION_POSITION' }, { status: 422 });
  const hasUpload = file instanceof File && file.size > 0;
  const hasAnswer = Boolean(parsed.data.puzzleAnswer?.trim());
  const canKeepPuzzle = Boolean(existing?.puzzle);
  if (!canKeepPuzzle && hasUpload !== hasAnswer) return NextResponse.json({ error: 'IMAGE_AND_ANSWER_REQUIRED_TO_SAVE_PUZZLE' }, { status: 422 });
  if (canKeepPuzzle && hasUpload && !hasAnswer) return NextResponse.json({ error: 'PUZZLE_ANSWER_REQUIRED' }, { status: 422 });
  let imageBytes: Buffer | null = null;
  let imageMeta: { width?: number; height?: number; format?: string } | null = null;
  try {
    if (file instanceof File && file.size > 0) {
    const input = Buffer.from(await file.arrayBuffer());
    const image = sharp(input, { limitInputPixels: 4096 * 4096 }).rotate();
    imageMeta = await image.metadata();
    if (!imageMeta.width || !imageMeta.height || imageMeta.width > 4096 || imageMeta.height > 4096 || !['png', 'jpeg', 'webp'].includes(imageMeta.format ?? '')) throw new Error('INVALID_IMAGE');
    imageBytes = await image.toFormat(imageMeta.format as 'png' | 'jpeg' | 'webp').toBuffer();
    if (imageBytes.length > 5 * 1024 * 1024) throw new Error('INVALID_IMAGE');
    }
  } catch {
    return NextResponse.json({ error: 'UNSUPPORTED_OR_INVALID_IMAGE' }, { status: 422 });
  }

  const sha256 = imageBytes && imageMeta ? createHash('sha256').update(imageBytes).digest('hex') : null;
  const mimeType = imageMeta ? `image/${imageMeta.format === 'jpeg' ? 'jpeg' : imageMeta.format}` : null;
  const date = new Date(`${parsed.data.playDate}T00:00:00.000Z`);
  const year = Number(parsed.data.playDate.slice(0, 4));
  const month = Number(parsed.data.playDate.slice(5, 7));
  try {
    const result = await db.$transaction(async (tx) => {
      const asset = imageBytes && imageMeta && sha256 && mimeType ? await tx.mediaAsset.upsert({
        where: { sha256 },
        create: { sha256, mimeType, bytes: new Uint8Array(imageBytes), byteSize: imageBytes.length, widthPx: imageMeta.width!, heightPx: imageMeta.height!, createdBy: actor.user.id },
        update: {}, select: { id: true },
      }) : null;
      const assetId = asset?.id ?? existing?.puzzle?.assetId;
      let season = existing ? await tx.season.findUnique({ where: { id: existing.seasonId }, include: { tiers: true } }) : await tx.season.findUnique({ where: { year_month: { year, month } }, include: { tiers: true } });
      if (!season && !existing) throw new Error('SEASON_NOT_CONFIGURED');
      if (season?.status === 'CLOSED') {
        throw new Error('SEASON_CLOSED');
      }
      if (!season) throw new Error('SEASON_NOT_CONFIGURED');
      if (assetId && await tx.collectibleTier.count({ where: { assetId } })) throw new Error('MYSTERY_IMAGE_MUST_BE_PRIVATE');
      const categoryIds = [...new Set(parsed.data.questions.map((q) => q.categoryId))];
      const categories = await tx.category.findMany({ where: { id: { in: categoryIds }, isActive: true }, select: { id: true } });
      if (categories.length !== categoryIds.length) throw new Error('INVALID_CATEGORY');
      const set = existing ?? await tx.dailySet.create({ data: { seasonId: season.id, playDate: date, createdBy: actor.user.id } });
      if (existing && parsed.data.questions.length) await tx.dailyTerritoryChallenge.deleteMany({ where: { dailySetId: set.id } });
      if (existing) {
        const positions = parsed.data.questions.map((question) => question.position);
        const ids = (await tx.challenge.findMany({ where: { dailySetId: set.id, position: { in: positions } }, select: { id: true } })).map((item) => item.id);
        await tx.challengeOption.deleteMany({ where: { challengeId: { in: ids } } });
        await tx.challenge.deleteMany({ where: { dailySetId: set.id, position: { in: positions } } });
      }
      let puzzleId = existing?.puzzle?.id ?? null;
      if (assetId && parsed.data.puzzleAnswer) {
        const puzzle = await tx.dailyPuzzle.upsert({
          where: { dailySetId: set.id },
          create: { dailySetId: set.id, assetId, answer: parsed.data.puzzleAnswer, explanation: parsed.data.puzzleExplanation, acceptedAnswers: [...new Set(parsed.data.acceptedAnswers)], tileRows: parsed.data.puzzleTileRows, tileColumns: parsed.data.puzzleTileColumns, revealOrder: tilePermutation(parsed.data.puzzleTileRows * parsed.data.puzzleTileColumns, undefined, set.id) },
          update: { assetId, answer: parsed.data.puzzleAnswer, explanation: parsed.data.puzzleExplanation, acceptedAnswers: [...new Set(parsed.data.acceptedAnswers)], tileRows: parsed.data.puzzleTileRows, tileColumns: parsed.data.puzzleTileColumns, revealOrder: tilePermutation(parsed.data.puzzleTileRows * parsed.data.puzzleTileColumns, undefined, set.id) },
        });
        puzzleId = puzzle.id;
        const puzzleAsset = imageBytes ? { bytes: new Uint8Array(imageBytes) } : await tx.mediaAsset.findUnique({ where: { id: assetId }, select: { bytes: true } });
        if (!puzzleAsset) throw new Error('IMAGE_REQUIRED');
        await writePuzzleTiles(tx, puzzle.id, puzzleAsset.bytes, puzzle.tileRows, puzzle.tileColumns);
      }
      await Promise.all(parsed.data.questions.map((input) => {
        const q = questionData(input);
        const errors = validateChallengeContent(q.mode, q.publicConfig as never, q.rewardRules as never, q.options.map((o, i) => ({ id: String(i), label: o.label, numericValue: o.numericValue ? BigInt(o.numericValue) : undefined, correctFlag: o.correctFlag, orderRank: o.orderRank })));
        if (errors.length) throw new Error(`QUESTION_${input.position}:${errors.join(', ')}`);
        return tx.challenge.create({ data: {
          dailySetId: set.id, seasonId: season.id, position: q.position, half: q.half, mode: q.mode, categoryId: q.categoryId,
          title: q.title, prompt: q.prompt, publicConfig: q.publicConfig as Prisma.InputJsonValue, rewardRules: q.rewardRules as Prisma.InputJsonValue,
          timeLimitSec: q.timeLimitSec, explanation: '', sourceRefs: [],
          options: { create: q.options.map((o) => ({ ...o, numericValue: o.numericValue === undefined ? undefined : BigInt(o.numericValue) })) },
        } });
      }));
      const savedCount = await tx.challenge.count({ where: { dailySetId: set.id } });
      await tx.adminAudit.create({ data: { actorId: actor.user.id, action: existing ? 'EDIT' : 'CREATE', entityType: 'DAILY_SET', entityId: set.id, details: { playDate: parsed.data.playDate, puzzleId, packaged: true } } });
      return { set, puzzleId, assetId: puzzleId ? assetId : existing?.puzzle?.assetId ?? null, savedCount, tileCount: puzzleId && assetId ? parsed.data.puzzleTileRows * parsed.data.puzzleTileColumns : 0 };
    }, { isolationLevel: 'Serializable' });
    return NextResponse.json({ id: result.set.id, status: result.set.status, playDate: parsed.data.playDate, puzzleId: result.puzzleId, assetId: result.assetId, savedQuestionCount: result.savedCount, tileCount: result.tileCount }, { status: updating ? 200 : 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.startsWith('SEASON_INVALID:')) return NextResponse.json({ error: 'SEASON_NEEDS_ATTENTION', details: message.slice(15) }, { status: 422 });
    if (['SEASON_CLOSED', 'SEASON_NOT_CONFIGURED', 'INVALID_CATEGORY', 'MYSTERY_IMAGE_MUST_BE_PRIVATE'].includes(message)) return NextResponse.json({ error: message }, { status: 422 });
    if (message === 'IMAGE_REQUIRED') return NextResponse.json({ error: message }, { status: 400 });
    if (message.startsWith('QUESTION_')) return NextResponse.json({ error: 'INVALID_QUESTION', details: message.slice(message.indexOf(':') + 1) }, { status: 422 });
    if (message.includes('Unique constraint')) return NextResponse.json({ error: 'DATE_OR_IMAGE_ALREADY_USED' }, { status: 409 });
    console.error('Admin daily package create failed', error);
    return NextResponse.json({ error: 'PACKAGE_SAVE_FAILED' }, { status: 409 });
  }
}

export async function POST(request: Request) { return savePackage(request, false); }
export async function PUT(request: Request) { return savePackage(request, true); }
