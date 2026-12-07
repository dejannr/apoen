import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { adminIdentity } from '@/server/admin';
import { sameOrigin } from '@/server/http';
import { belgradeDate, isFutureBelgradeDate } from '@/server/calendar';

export async function GET() {
  const admin = await adminIdentity();
  if ('error' in admin) return NextResponse.json({ error: admin.error }, { status: admin.error === 'UNAUTHENTICATED' ? 401 : 403 });

  const rows = await db.dailySet.findMany({
    orderBy: { playDate: 'desc' },
    include: {
      season: { select: { year: true, month: true, collectibleTheme: true } },
      mapVersion: { select: { id: true, name: true, version: true, attribution: true } },
      territoryChallenges: { include: { territory: { select: { id: true, cityName: true, displayOrder: true } } } },
      puzzle: { select: { assetId: true, answer: true, acceptedAnswers: true, explanation: true, tileRows: true, tileColumns: true, _count: { select: { tiles: true } } } },
      challenges: {
        orderBy: { position: 'asc' },
        include: {
          category: { select: { name: true } },
          options: { orderBy: { sortOrder: 'asc' } },
          _count: { select: { attempts: true } },
        },
      },
      _count: { select: { challenges: true, territoryChallenges: true } },
    },
  });

  return NextResponse.json(rows.map((set) => ({
    ...set,
    editableAfterToday: isFutureBelgradeDate(set.playDate),
    dailyQuizComplete: Boolean(set.puzzle?.answer?.trim()) && set.challenges.length === 8 && Boolean(set.mapVersionId) && Boolean(set.rulesSnapshot) && set.territoryChallenges.length === 8 && Boolean(set.puzzle && set.puzzle._count.tiles === set.puzzle.tileRows * set.puzzle.tileColumns),
    challenges: set.challenges.map((challenge) => ({
      ...challenge,
      options: challenge.options.map((option) => ({ ...option, numericValue: option.numericValue?.toString() ?? null })),
    })),
  })), {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'INVALID_ORIGIN' }, { status: 403 });
  const admin = await adminIdentity();
  if ('error' in admin) return NextResponse.json({ error: admin.error }, { status: admin.error === 'UNAUTHENTICATED' ? 401 : 403 });

  const parsed = z.object({ seasonId: z.string().uuid(), playDate: z.string().date() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  if (parsed.data.playDate <= belgradeDate()) return NextResponse.json({ error: 'ONLY_FUTURE_DATES' }, { status: 422 });

  const season = await db.season.findUnique({ where: { id: parsed.data.seasonId } });
  if (!season || season.status === 'CLOSED' || parsed.data.playDate.slice(0, 7) !== `${season.year}-${String(season.month).padStart(2, '0')}`) {
    return NextResponse.json({ error: 'INVALID_SEASON_OR_DATE' }, { status: 422 });
  }

  try {
    const set = await db.dailySet.create({ data: { seasonId: season.id, playDate: new Date(`${parsed.data.playDate}T00:00:00Z`), createdBy: admin.user.id } });
    await db.adminAudit.create({ data: { actorId: admin.user.id, action: 'CREATE', entityType: 'DAILY_SET', entityId: set.id, details: { playDate: parsed.data.playDate } } });
    return NextResponse.json(set, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'DATE_ALREADY_EXISTS' }, { status: 409 });
  }
}
