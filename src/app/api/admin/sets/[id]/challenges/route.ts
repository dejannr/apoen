import { NextResponse } from 'next/server';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { adminIdentity } from '@/server/admin';
import { db } from '@/server/db';
import { sameOrigin } from '@/server/http';
import { isFutureBelgradeDate } from '@/server/calendar';

const option = z.object({
  label: z.string().trim().min(1).max(300),
  sortOrder: z.number().int().positive(),
  numericValue: z.string().regex(/^-?\d+$/).optional(),
  correctFlag: z.boolean().optional(),
  orderRank: z.number().int().positive().optional(),
  explanation: z.string().optional(),
});

const challenge = z.object({
  position: z.number().int().min(1).max(8),
  mode: z.enum(['EDGE', 'CONFIDENCE', 'ORDER', 'HIGH_LOW']),
  categoryId: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  prompt: z.string().trim().min(1).max(3000),
  publicConfig: z.record(z.string(), z.unknown()),
  rewardRules: z.record(z.string(), z.unknown()),
  timeLimitSec: z.number().int().min(15).max(180),
  explanation: z.string(),
  sourceRefs: z.array(z.record(z.string(), z.unknown())),
  options: z.array(option).min(2).max(20),
});

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'INVALID_ORIGIN' }, { status: 403 });
  const admin = await adminIdentity();
  if ('error' in admin) return NextResponse.json({ error: admin.error }, { status: admin.error === 'UNAUTHENTICATED' ? 401 : 403 });

  const id = (await params).id;
  const parsed = challenge.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT', details: parsed.error.flatten() }, { status: 400 });

  try {
    const row = await db.$transaction(async (tx) => {
      const set = await tx.dailySet.findUnique({ where: { id }, select: { id: true, seasonId: true, playDate: true, status: true } });
      if (!set || set.status !== 'DRAFT' || !isFutureBelgradeDate(set.playDate)) throw new Error('NOT_EDITABLE');

      const old = await tx.challenge.findUnique({ where: { dailySetId_position: { dailySetId: id, position: parsed.data.position } } });
      if (old) {
        await tx.challengeOption.deleteMany({ where: { challengeId: old.id } });
        await tx.challenge.delete({ where: { id: old.id } });
      }

      const data = parsed.data;
      const created = await tx.challenge.create({
        data: {
          dailySetId: id,
          seasonId: set.seasonId,
          position: data.position,
          half: data.position <= 4 ? 1 : 2,
          mode: data.mode,
          categoryId: data.categoryId,
          title: data.title,
          prompt: data.prompt,
          publicConfig: data.publicConfig as Prisma.InputJsonValue,
          rewardRules: data.rewardRules as Prisma.InputJsonValue,
          timeLimitSec: data.timeLimitSec,
          explanation: data.explanation,
          sourceRefs: data.sourceRefs as Prisma.InputJsonValue,
          options: { create: data.options.map((item) => ({ ...item, numericValue: item.numericValue === undefined ? undefined : BigInt(item.numericValue) })) },
        },
      });
      await tx.adminAudit.create({ data: { actorId: admin.user.id, action: 'EDIT', entityType: 'CHALLENGE', entityId: created.id, details: { setId: id, position: data.position, mode: data.mode } } });
      return created;
    }, { isolationLevel: 'Serializable' });

    return NextResponse.json(row, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'NOT_EDITABLE') return NextResponse.json({ error: 'NOT_EDITABLE' }, { status: 409 });
    return NextResponse.json({ error: 'CHALLENGE_CONFLICT' }, { status: 409 });
  }
}
