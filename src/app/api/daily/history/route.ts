import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { resolvePlayIdentity } from '@/server/guest-play';
import { belgradeDate } from '@/server/calendar';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const identity = await resolvePlayIdentity(request);
    const sets = await db.dailySet.findMany({
      where: { status: 'PUBLISHED', mapVersionId: { not: null }, playDate: { lt: new Date(`${belgradeDate()}T00:00:00.000Z`) }, season: { status: { in: ['PUBLISHED', 'CLOSED'] } } },
      orderBy: { playDate: 'desc' },
      take: 90,
      include: {
        challenges: { select: { attempts: { where: { userId: identity.userId }, select: { status: true, baseAward: true, finalReward: true, totalAward: true, jokerUsed: true, jokerMultiplier: true } } } },
        playerStates: { where: { userId: identity.userId }, select: { mysterySolvedAt: true, mysteryBonus: true } },
        puzzleGuesses: { where: { userId: identity.userId, isCorrect: true }, select: { id: true } },
      },
    });
    const days = sets.map((set) => {
      const attempts = set.challenges.flatMap((challenge) => challenge.attempts);
      const completed = attempts.filter((attempt) => attempt.status !== 'ACTIVE');
      const baseEarned = completed.reduce((sum, attempt) => sum + (attempt.baseAward ?? attempt.finalReward ?? 0), 0);
      const challengeTotal = completed.reduce((sum, attempt) => sum + (attempt.totalAward ?? (attempt.finalReward ?? 0) * (attempt.jokerUsed ? attempt.jokerMultiplier : 1)), 0);
      const state = set.playerStates[0];
      const mysterySolved = Boolean(state?.mysterySolvedAt || set.puzzleGuesses.length);
      return {
        date: set.playDate.toISOString().slice(0, 10),
        completedCount: completed.length,
        baseEarned,
        totalEarned: challengeTotal + (state?.mysteryBonus ?? 0),
        mysterySolved,
      };
    });
    return NextResponse.json({ days }, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' } });
  } catch (error) {
    const code = (error as Error).message;
    return NextResponse.json({ error: code === 'UNAUTHENTICATED' ? code : 'HISTORY_UNAVAILABLE' }, { status: code === 'UNAUTHENTICATED' ? 401 : 500, headers: { 'Cache-Control': 'private, no-store' } });
  }
}
