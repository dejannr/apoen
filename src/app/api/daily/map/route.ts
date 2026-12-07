import { NextResponse } from 'next/server';
import { resolvePlayIdentity } from '@/server/guest-play';
import { belgradeDate } from '@/server/calendar';
import { attemptSnapshot } from '@/server/game';
import { getDailyMap } from '@/server/daily-map';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const identity = await resolvePlayIdentity(request);
    const date = new URL(request.url).searchParams.get('date') ?? belgradeDate();
    const parsedDate = new Date(`${date}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || date > belgradeDate()) return NextResponse.json({ error: 'DATE_NOT_AVAILABLE' }, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
    let data = await getDailyMap(identity.userId, date);
    if (!data) return NextResponse.json({ error: 'DAY_NOT_CONFIGURED', playDate: date }, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
    if (!data.historical && data.activeAttemptId) {
      const attempt = await attemptSnapshot(identity.userId, data.activeAttemptId);
      if (attempt.status !== 'ACTIVE') data = await getDailyMap(identity.userId);
    }
    if (!data) return NextResponse.json({ error: 'DAY_NOT_CONFIGURED' }, { status: 404 });
    return NextResponse.json(data, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' } });
  } catch (error) {
    const code = (error as Error).message;
    return NextResponse.json({ error: code === 'UNAUTHENTICATED' ? code : 'MAP_UNAVAILABLE' }, { status: code === 'UNAUTHENTICATED' ? 401 : 500, headers: { 'Cache-Control': 'private, no-store' } });
  }
}
