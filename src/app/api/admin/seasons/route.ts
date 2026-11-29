import { NextResponse } from 'next/server';
import { z } from 'zod';
import { adminIdentity } from '@/server/admin';
import { db } from '@/server/db';
import { sameOrigin } from '@/server/http';
import { belgradeMidnightUtc } from '@/server/calendar';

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

export async function GET() {
  const admin = await adminIdentity();
  if ('error' in admin) return NextResponse.json({ error: admin.error }, { status: admin.error === 'UNAUTHENTICATED' ? 401 : 403 });
  const seasons = await db.season.findMany({
    orderBy: [{ year: 'desc' }, { month: 'desc' }],
    include: {
      tiers: {
        orderBy: { tierNo: 'asc' },
        include: { asset: { select: { id: true, mimeType: true, widthPx: true, heightPx: true } } },
      },
      _count: { select: { sets: true } },
    },
  });
  return NextResponse.json(seasons, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'INVALID_ORIGIN' }, { status: 403 });
  const admin = await adminIdentity();
  if ('error' in admin) return NextResponse.json({ error: admin.error }, { status: admin.error === 'UNAUTHENTICATED' ? 401 : 403 });

  const parsed = z.object({
    year: z.number().int().min(2020).max(2200),
    month: z.number().int().min(1).max(12),
    theme: z.string().trim().min(1).max(120),
    tiers: z.array(tierSchema).max(100).default([]),
  }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT', details: parsed.error.flatten() }, { status: 400 });
  const data = parsed.data;
  if (!tiersAreValid(data.tiers)) return NextResponse.json({ error: 'INVALID_TIERS' }, { status: 422 });

  const startsAt = belgradeMidnightUtc(data.year, data.month, 1);
  const endsAt = belgradeMidnightUtc(data.year, data.month + 1, 1);
  try {
    const season = await db.$transaction(async (tx) => {
      const created = await tx.season.create({ data: {
        year: data.year,
        month: data.month,
        startsAt,
        endsAt,
        collectibleTheme: data.theme,
        createdBy: admin.user.id,
      } });
      if (data.tiers.length) await tx.collectibleTier.createMany({ data: data.tiers.map((tier) => ({ ...tier, seasonId: created.id })) });
      await tx.adminAudit.create({ data: {
        actorId: admin.user.id,
        action: 'CREATE',
        entityType: 'SEASON',
        entityId: created.id,
        details: { year: data.year, month: data.month, theme: data.theme, tierCount: data.tiers.length },
      } });
      return tx.season.findUniqueOrThrow({ where: { id: created.id }, include: { tiers: { orderBy: { tierNo: 'asc' } } } });
    });
    return NextResponse.json(season, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'SEASON_OR_ASSET_CONFLICT' }, { status: 409 });
  }
}
