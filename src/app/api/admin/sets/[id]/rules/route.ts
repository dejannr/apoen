import { NextResponse } from 'next/server';
import { z } from 'zod';
import { adminIdentity } from '@/server/admin';
import { db } from '@/server/db';
import { sameOrigin } from '@/server/http';

const schema = z.object({
  jokerLimit: z.number().int().min(0).max(3),
  jokerMultiplier: z.number().int().min(1).max(5),
  mysteryBonusByCompleted: z.array(z.number().int().min(0).max(100000).multipleOf(10)).length(8),
  guessCooldownSeconds: z.number().int().min(1).max(60),
  territoryBands: z.array(z.object({ minBasisPoints: z.number().int().min(0).max(10000), color: z.string().regex(/^#[0-9a-f]{6}$/i), label: z.string().trim().min(2).max(50) })).length(4),
});

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'INVALID_ORIGIN' }, { status: 403 });
  const actor = await adminIdentity();
  if ('error' in actor) return NextResponse.json({ error: actor.error }, { status: actor.error === 'UNAUTHENTICATED' ? 401 : 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_RULES' }, { status: 400 });
  const bands = parsed.data.territoryBands;
  const ladder = parsed.data.mysteryBonusByCompleted;
  if (bands.map((band) => band.minBasisPoints).join(',') !== '0,1,4000,8000' || ladder.some((amount, index) => index > 0 && ladder[index - 1] < amount)) return NextResponse.json({ error: 'INVALID_RULE_ORDER' }, { status: 422 });
  const id = (await params).id;
  try {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM daily_sets WHERE id=${id}::uuid FOR UPDATE`;
      const set = await tx.dailySet.findUnique({ where: { id }, select: { status: true } });
      if (!set || set.status !== 'DRAFT') throw new Error('PUBLISHED_SET_IMMUTABLE');
      await tx.dailySet.update({ where: { id }, data: { rulesSnapshot: { ...parsed.data, tileRows: 8, tileColumns: 10 } } });
      await tx.adminAudit.create({ data: { actorId: actor.user.id, action: 'EDIT', entityType: 'DAILY_RULES', entityId: id, details: parsed.data } });
    }, { isolationLevel: 'Serializable' });
    return NextResponse.json({ saved: true });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 409 });
  }
}
