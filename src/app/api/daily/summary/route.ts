import { NextResponse } from 'next/server';
import { resolvePlayIdentity } from '@/server/guest-play';
import { getDailyMap } from '@/server/daily-map';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const identity = await resolvePlayIdentity(request);
    const data = await getDailyMap(identity.userId);
    if (!data) return NextResponse.json({ error: 'DAY_NOT_CONFIGURED' }, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
    return NextResponse.json({ playDate: data.playDate, ...data.progress, jokerCount: data.joker.usedCount, jokerLimit: data.joker.limit, mysterySolved: data.mystery?.solved ?? false, mysteryBonus: data.mystery?.reward ?? 0, mysteryAnswer: data.mystery?.answer ?? null, mysteryExplanation: data.mystery?.explanation ?? null, tilesRevealed: data.mystery?.revealedCount ?? 0 }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const code = (error as Error).message;
    return NextResponse.json({ error: code === 'UNAUTHENTICATED' ? code : 'MAP_UNAVAILABLE' }, { status: code === 'UNAUTHENTICATED' ? 401 : 500, headers: { 'Cache-Control': 'private, no-store' } });
  }
}
