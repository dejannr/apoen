import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/server/auth';
import { belgradeDate } from '@/server/calendar';
import { db } from '@/server/db';

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  const date = new URL(request.url).searchParams.get('date') ?? belgradeDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: 'INVALID_DATE' }, { status: 400 });
  const userId = (session.user as { id: string }).id;
  const set = await db.dailySet.findUnique({ where: { playDate: new Date(`${date}T00:00:00Z`) }, include: { challenges: { orderBy: { position: 'asc' }, include: { attempts: { where: { userId }, select: { status: true, finalReward: true, totalAward: true, jokerMultiplier: true, finishedAt: true, jokerUsed: true } } } } } });
  const results = (set?.challenges ?? []).map((challenge) => {
    const attempt = challenge.attempts[0];
    return { position: challenge.position, half: challenge.half, mode: challenge.mode, status: String(attempt?.status ?? 'NOT_PLAYED'), reward: attempt?.totalAward ?? (attempt?.finalReward ?? 0) * (attempt?.jokerUsed ? attempt.jokerMultiplier : 1), jokerUsed: attempt?.jokerUsed ?? false, finishedAt: attempt?.finishedAt?.toISOString() ?? null };
  });
  return NextResponse.json({ date, halves: [1, 2].map((half) => {
    const items = results.filter((result) => result.half === half);
    return { half, completed: items.filter((item) => item.status !== 'NOT_PLAYED').length, total: items.reduce((sum, item) => sum + item.reward, 0), challenges: items };
  }) }, { headers: { 'Cache-Control': 'private, no-store' } });
}
