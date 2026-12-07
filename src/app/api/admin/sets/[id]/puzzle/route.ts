import { NextResponse } from 'next/server';
import { z } from 'zod';
import { adminIdentity } from '@/server/admin';
import { sameOrigin } from '@/server/http';
import { db } from '@/server/db';
import { writePuzzleTiles } from '@/server/puzzle-tiles';

const schema = z.object({
  assetId: z.string().uuid(),
  answer: z.string().trim().min(2).max(80),
  explanation: z.string().trim().max(500).default(''),
  acceptedAnswers: z.array(z.string().trim().min(1).max(160)).max(30).default([]),
  tileRows: z.number().int().min(1).max(20).default(8),
  tileColumns: z.number().int().min(1).max(20).default(10),
  revealOrder: z.array(z.number().int().min(0).max(399)).optional(),
});

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'INVALID_ORIGIN' }, { status: 403 });
  const actor = await adminIdentity();
  if ('error' in actor) return NextResponse.json({ error: actor.error }, { status: actor.error === 'UNAUTHENTICATED' ? 401 : 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  const id = (await params).id;
  const set = await db.dailySet.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!set || set.status !== 'DRAFT') return NextResponse.json({ error: 'PUBLISHED_SET_IMMUTABLE' }, { status: 409 });
  const attempts = await db.attempt.count({ where: { challenge: { dailySetId: id } } });
  const guesses = await db.dailyPuzzleGuess.count({ where: { dailySetId: id } });
  if (attempts || guesses) return NextResponse.json({ error: 'SET_ALREADY_PLAYED' }, { status: 409 });
  if (parsed.data.revealOrder && (parsed.data.revealOrder.length !== parsed.data.tileRows * parsed.data.tileColumns || new Set(parsed.data.revealOrder).size !== parsed.data.revealOrder.length || parsed.data.revealOrder.some((value) => value >= parsed.data.tileRows * parsed.data.tileColumns))) return NextResponse.json({ error: 'INVALID_REVEAL_ORDER' }, { status: 400 });
  const asset = await db.mediaAsset.findUnique({ where: { id: parsed.data.assetId }, select: { mimeType: true, byteSize: true, bytes: true, sha256: true } });
  if (!asset || !asset.mimeType.startsWith('image/') || asset.byteSize > 5 * 1024 * 1024 || !asset.bytes.length) return NextResponse.json({ error: 'INVALID_ASSET' }, { status: 422 });
  try {
    const puzzle = await db.$transaction(async (tx) => {
      const currentSet = await tx.dailySet.findUnique({ where: { id }, select: { status: true } });
      if (!currentSet || currentSet.status !== 'DRAFT') throw new Error('PUBLISHED_SET_IMMUTABLE');
      if (await tx.attempt.count({ where: { challenge: { dailySetId: id } } }) || await tx.dailyPuzzleGuess.count({ where: { dailySetId: id } })) throw new Error('SET_ALREADY_PLAYED');
      const existing = await tx.dailyPuzzle.findUnique({ where: { dailySetId: id } });
      const revealOrder = parsed.data.revealOrder ?? Array.from({ length: parsed.data.tileRows * parsed.data.tileColumns }, (_, index) => index);
      const row = await tx.dailyPuzzle.upsert({
        where: { dailySetId: id },
        create: { dailySetId: id, assetId: parsed.data.assetId, answer: parsed.data.answer, explanation: parsed.data.explanation, acceptedAnswers: [...new Set(parsed.data.acceptedAnswers.filter(Boolean))], tileRows: parsed.data.tileRows, tileColumns: parsed.data.tileColumns, revealOrder },
        update: { assetId: parsed.data.assetId, answer: parsed.data.answer, explanation: parsed.data.explanation, acceptedAnswers: [...new Set(parsed.data.acceptedAnswers.filter(Boolean))], tileRows: parsed.data.tileRows, tileColumns: parsed.data.tileColumns, revealOrder },
      });
      const tileCount = await writePuzzleTiles(tx, row.id, asset.bytes, row.tileRows, row.tileColumns);
      await tx.adminAudit.create({ data: { actorId: actor.user.id, action: existing ? 'EDIT' : 'CREATE', entityType: 'DAILY_PUZZLE', entityId: row.id, details: { dailySetId: id, assetId: parsed.data.assetId, tileCount } } });
      return { id: row.id, dailySetId: row.dailySetId, tileRows: row.tileRows, tileColumns: row.tileColumns, tileCount };
    }, { isolationLevel: 'Serializable' });
    return NextResponse.json(puzzle);
  } catch (error) {
    const code = (error as Error).message;
    return NextResponse.json({ error: ['SET_ALREADY_PLAYED', 'PUBLISHED_SET_IMMUTABLE'].includes(code) ? code : 'ASSET_ALREADY_ASSIGNED_OR_PUZZLE_LOCKED' }, { status: 409 });
  }
}
