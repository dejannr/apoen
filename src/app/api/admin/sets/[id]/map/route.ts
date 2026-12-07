import { NextResponse } from 'next/server';
import { z } from 'zod';
import { adminIdentity } from '@/server/admin';
import { db } from '@/server/db';
import { sameOrigin } from '@/server/http';

const schema = z.object({ mapVersionId: z.string().uuid(), assignments: z.array(z.object({ challengeId: z.string().uuid(), territoryId: z.string().uuid() })).length(8) });

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await adminIdentity();
  if ('error' in actor) return NextResponse.json({ error: actor.error }, { status: actor.error === 'UNAUTHENTICATED' ? 401 : 403 });
  const id = (await params).id;
  const set = await db.dailySet.findUnique({ where: { id }, include: { mapVersion: { select: { id: true, name: true, version: true } }, territoryChallenges: { include: { territory: { select: { id: true, cityName: true, displayOrder: true } } } }, puzzle: { select: { answer: true, explanation: true, tileRows: true, tileColumns: true, _count: { select: { tiles: true } } } }, challenges: { orderBy: { position: 'asc' }, select: { id: true, position: true, mode: true, title: true, category: { select: { name: true } } } } } });
  if (!set) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return NextResponse.json({ id: set.id, playDate: set.playDate.toISOString().slice(0, 10), status: set.status, mapVersion: set.mapVersion, assignments: set.territoryChallenges.map((item) => ({ challengeId: item.challengeId, territoryId: item.territoryId, cityName: item.territory.cityName })), rulesSnapshot: set.rulesSnapshot, puzzle: set.puzzle ? { hasAnswer: Boolean(set.puzzle.answer.trim()), explanation: set.puzzle.explanation, tileRows: set.puzzle.tileRows, tileColumns: set.puzzle.tileColumns, tileCount: set.puzzle._count.tiles } : null, challenges: set.challenges }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'INVALID_ORIGIN' }, { status: 403 });
  const actor = await adminIdentity();
  if ('error' in actor) return NextResponse.json({ error: actor.error }, { status: actor.error === 'UNAUTHENTICATED' ? 401 : 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || new Set(parsed.data?.assignments.map((item) => item.challengeId)).size !== 8 || new Set(parsed.data?.assignments.map((item) => item.territoryId)).size !== 8) return NextResponse.json({ error: 'INVALID_ASSIGNMENTS' }, { status: 400 });
  const id = (await params).id;
  try {
    const result = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM daily_sets WHERE id=${id}::uuid FOR UPDATE`;
      const set = await tx.dailySet.findUnique({ where: { id }, select: { id: true, status: true, mapVersionId: true, challenges: { select: { id: true } } } });
      if (!set || set.status !== 'DRAFT') throw new Error('PUBLISHED_SET_IMMUTABLE');
      if (await tx.attempt.count({ where: { challenge: { dailySetId: id } } }) || await tx.dailyPuzzleGuess.count({ where: { dailySetId: id } })) throw new Error('SET_ALREADY_PLAYED');
      if (set.challenges.length !== 8 || new Set(parsed.data.assignments.map((item) => item.challengeId)).size !== 8 || set.challenges.some((challenge) => !parsed.data.assignments.some((item) => item.challengeId === challenge.id))) throw new Error('INVALID_CHALLENGE_ASSIGNMENTS');
      const map = await tx.mapVersion.findUnique({ where: { id: parsed.data.mapVersionId }, include: { territories: { select: { id: true, mapVersionId: true } } } });
      if (!map || map.status !== 'PUBLISHED' || map.territories.length !== 8 || parsed.data.assignments.some((item) => !map.territories.some((territory) => territory.id === item.territoryId))) throw new Error('INVALID_MAP_VERSION');
      await tx.dailyTerritoryChallenge.deleteMany({ where: { dailySetId: id } });
      await tx.dailySet.update({ where: { id }, data: { mapVersionId: map.id } });
      await tx.dailyTerritoryChallenge.createMany({ data: parsed.data.assignments.map((item) => ({ dailySetId: id, challengeId: item.challengeId, territoryId: item.territoryId })) });
      await tx.adminAudit.create({ data: { actorId: actor.user.id, action: 'EDIT', entityType: 'DAILY_MAP_ASSIGNMENT', entityId: id, details: { mapVersionId: map.id, assignmentCount: 8 } } });
      return { mapVersionId: map.id, assignments: parsed.data.assignments };
    }, { isolationLevel: 'Serializable' });
    return NextResponse.json(result);
  } catch (error) {
    const code = (error as Error).message;
    return NextResponse.json({ error: code }, { status: ['PUBLISHED_SET_IMMUTABLE','SET_ALREADY_PLAYED'].includes(code) ? 409 : 422 });
  }
}
