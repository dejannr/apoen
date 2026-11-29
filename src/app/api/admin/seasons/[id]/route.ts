import { NextResponse } from 'next/server';
import { z } from 'zod';
import { adminIdentity } from '@/server/admin';
import { db } from '@/server/db';
import { sameOrigin } from '@/server/http';

const tierSchema = z.object({
  tierNo: z.number().int().positive(),
  thresholdAmount: z.number().int().nonnegative(),
  tierName: z.string().trim().min(1).max(120),
  description: z.string().max(1000),
  assetId: z.string().uuid(),
  assetAlt: z.string().trim().min(1).max(250),
});

function tiersAreValid(tiers: z.infer<typeof tierSchema>[]) {
  if (tiers.length === 0) return true;
  const ordered = [...tiers].sort((a, b) => a.tierNo - b.tierNo);
  return ordered[0].thresholdAmount === 0
    && ordered.every((tier, index) => tier.tierNo === index + 1 && (index === 0 || tier.thresholdAmount > ordered[index - 1].thresholdAmount));
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await adminIdentity();
  if ('error' in admin) return NextResponse.json({ error: admin.error }, { status: admin.error === 'UNAUTHENTICATED' ? 401 : 403 });
  const { id } = await params;
  const season = await db.season.findUnique({
    where: { id },
    include: {
      tiers: { orderBy: { tierNo: 'asc' }, include: { asset: { select: { id: true, mimeType: true, byteSize: true, widthPx: true, heightPx: true } } } },
      _count: { select: { sets: true } },
    },
  });
  if (!season) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return NextResponse.json(season, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'INVALID_ORIGIN' }, { status: 403 });
  const admin = await adminIdentity();
  if ('error' in admin) return NextResponse.json({ error: admin.error }, { status: admin.error === 'UNAUTHENTICATED' ? 401 : 403 });
  const parsed = z.object({
    theme: z.string().trim().min(1).max(120),
    tiers: z.array(tierSchema).max(100),
  }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT', details: parsed.error.flatten() }, { status: 400 });
  if (!tiersAreValid(parsed.data.tiers)) return NextResponse.json({ error: 'INVALID_TIERS' }, { status: 422 });

  const { id } = await params;
  try {
    const season = await db.$transaction(async (tx) => {
      const current = await tx.season.findUnique({ where: { id }, select: { status: true } });
      if (!current || current.status !== 'DRAFT') throw new Error('NOT_EDITABLE');
      await tx.season.update({ where: { id }, data: { collectibleTheme: parsed.data.theme } });
      await tx.collectibleTier.deleteMany({ where: { seasonId: id } });
      if (parsed.data.tiers.length) {
        await tx.collectibleTier.createMany({ data: parsed.data.tiers.map((tier) => ({ ...tier, seasonId: id })) });
      }
      await tx.adminAudit.create({ data: {
        actorId: admin.user.id,
        action: 'EDIT',
        entityType: 'SEASON',
        entityId: id,
        details: { theme: parsed.data.theme, tierCount: parsed.data.tiers.length },
      } });
      return tx.season.findUniqueOrThrow({ where: { id }, include: { tiers: { orderBy: { tierNo: 'asc' } } } });
    }, { isolationLevel: 'Serializable' });
    return NextResponse.json(season);
  } catch (error) {
    if (error instanceof Error && error.message === 'NOT_EDITABLE') return NextResponse.json({ error: 'NOT_EDITABLE' }, { status: 409 });
    return NextResponse.json({ error: 'TIER_CONFLICT' }, { status: 422 });
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'INVALID_ORIGIN' }, { status: 403 });
  const admin = await adminIdentity();
  if ('error' in admin) return NextResponse.json({ error: admin.error }, { status: admin.error === 'UNAUTHENTICATED' ? 401 : 403 });
  const parsed = z.object({ theme: z.string().trim().min(1).max(120) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  const { id } = await params;
  const result = await db.$transaction(async (tx) => {
    const season = await tx.season.findUnique({ where: { id }, select: { status: true } });
    if (!season || season.status !== 'DRAFT') return null;
    const updated = await tx.season.update({ where: { id }, data: { collectibleTheme: parsed.data.theme } });
    await tx.adminAudit.create({ data: { actorId: admin.user.id, action: 'EDIT', entityType: 'SEASON', entityId: id, details: { theme: parsed.data.theme } } });
    return updated;
  });
  if (!result) return NextResponse.json({ error: 'NOT_EDITABLE' }, { status: 409 });
  return NextResponse.json(result);
}
