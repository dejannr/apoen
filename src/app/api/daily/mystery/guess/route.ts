import { NextResponse } from 'next/server';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { resolvePlayIdentity } from '@/server/guest-play';
import { belgradeDate } from '@/server/calendar';
import { sameOrigin } from '@/server/http';
import { clientIp, rateLimit } from '@/server/rate-limit';
import { answerKey, dailyRules, mysteryBonusForCompleted, revealedTileCount, splitIntoBanknotes } from '@/server/daily-map';

export const dynamic = 'force-dynamic';
const schema = z.object({ answer: z.string().trim().min(1).max(160), requestId: z.string().uuid() });

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'INVALID_ORIGIN' }, { status: 403 });
  let identity;
  try { identity = await resolvePlayIdentity(request); }
  catch (error) { return NextResponse.json({ error: (error as Error).message }, { status: 401 }); }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  const date = belgradeDate();
  const set = await db.dailySet.findFirst({ where: { playDate: new Date(`${date}T00:00:00Z`), status: 'PUBLISHED', season: { status: 'PUBLISHED' }, mapVersionId: { not: null } }, select: { id: true, seasonId: true } });
  if (!set) return NextResponse.json({ error: 'DAY_NOT_CONFIGURED' }, { status: 404 });
  const normalized = answerKey(parsed.data.answer);
  try {
    const result = await db.$transaction(async (tx) => {
      const season = await tx.dailySet.findUniqueOrThrow({ where: { id: set.id }, select: { seasonId: true } });
      await tx.$queryRaw`SELECT id FROM seasons WHERE id=${season.seasonId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM users WHERE id=${identity.userId}::uuid FOR UPDATE`;
      await tx.dailyPlayerState.upsert({ where: { userId_dailySetId: { userId: identity.userId, dailySetId: set.id } }, create: { userId: identity.userId, dailySetId: set.id }, update: {} });
      await tx.$queryRaw`SELECT user_id FROM daily_player_states WHERE user_id=${identity.userId}::uuid AND daily_set_id=${set.id}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM daily_sets WHERE id=${set.id}::uuid FOR UPDATE`;
      const replay = await tx.dailyPuzzleGuess.findFirst({ where: { userId: identity.userId, dailySetId: set.id, requestId: parsed.data.requestId } });
      if (replay) {
        if (replay.normalizedGuess !== normalized) throw new Error('IDEMPOTENCY_CONFLICT');
        return { correct: replay.isCorrect, reward: replay.bonusAward || replay.reward, solved: replay.isCorrect, revealedCount: replay.isCorrect ? 80 : replay.revealedCount, answer: replay.isCorrect ? undefined : null, replay: true };
      }
      const now = (await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`)[0].now;
      if (belgradeDate(now) !== date) throw new Error('DAY_CLOSED');
      const state = await tx.dailyPlayerState.findUniqueOrThrow({ where: { userId_dailySetId: { userId: identity.userId, dailySetId: set.id } } });
      if (state.completedCount < 1) throw new Error('GUESS_TOO_EARLY');
      if (await tx.attempt.count({ where: { userId: identity.userId, status: 'ACTIVE', challenge: { dailySetId: set.id } } })) throw new Error('GUESS_DURING_ATTEMPT');
      if (state.mysterySolvedAt) throw new Error('ALREADY_SOLVED');
      const config = await tx.dailySet.findUniqueOrThrow({ where: { id: set.id }, select: { rulesSnapshot: true, challenges: { select: { mode: true, rewardRules: true } }, puzzle: true } });
      if (!config.puzzle) throw new Error('MYSTERY_NOT_AVAILABLE');
      const rules = dailyRules(config.rulesSnapshot);
      const previous = await tx.dailyPuzzleGuess.findFirst({ where: { userId: identity.userId, dailySetId: set.id }, orderBy: { attemptedAt: 'desc' }, select: { attemptedAt: true } });
      const waitUntil = previous ? previous.attemptedAt.getTime() + rules.guessCooldownSeconds * 1000 : 0;
      if (now.getTime() < waitUntil) throw new Error(`GUESS_COOLDOWN:${Math.ceil((waitUntil - now.getTime()) / 1000)}`);
      const recentLimit = await rateLimit(identity.isGuest ? 'DAILY_MYSTERY_GUEST' : 'DAILY_MYSTERY', identity.userId, 12, 60_000);
      if (!recentLimit.allowed) throw new Error(`GUESS_COOLDOWN:${recentLimit.retryAfter}`);
      if (identity.isGuest) {
        const ipLimit = await rateLimit('DAILY_MYSTERY_IP', clientIp(request), 60, 5 * 60_000);
        if (!ipLimit.allowed) throw new Error(`GUESS_COOLDOWN:${ipLimit.retryAfter}`);
      }
      const aliases = Array.isArray(config.puzzle.acceptedAnswers) ? config.puzzle.acceptedAnswers.filter((value): value is string => typeof value === 'string') : [];
      const correct = [config.puzzle.answer, ...aliases].some((answer) => answerKey(answer) === normalized);
      const bonus = correct ? mysteryBonusForCompleted(state.completedCount, rules.mysteryBonusByCompleted) : 0;
      const maxByChallenge = config.challenges.reduce((sum, challenge) => {
        const rulesForChallenge = challenge.rewardRules as unknown as { bands?: [number, number][]; minCountBands?: [number, number][]; fallback?: number };
        const rewards = [...(rulesForChallenge.bands ?? []).map((band) => band[1]), ...(rulesForChallenge.minCountBands ?? []).map((band) => band[1]), ...(rulesForChallenge.fallback === undefined ? [] : [rulesForChallenge.fallback])];
        return sum + Math.max(0, ...rewards);
      }, 0);
      const tileCount = config.puzzle.tileRows * config.puzzle.tileColumns;
      const revealed = revealedTileCount(state.baseEarned, maxByChallenge, tileCount);
      const guess = await tx.dailyPuzzleGuess.create({ data: {
        userId: identity.userId, dailySetId: set.id, seasonId: season.seasonId,
        guessText: parsed.data.answer, normalizedGuess: normalized, requestId: parsed.data.requestId,
        isCorrect: correct, revealedCount: revealed, completedCountSnapshot: state.completedCount,
        reward: bonus, bonusAward: bonus, attemptedAt: now,
      } });
      if (correct) {
        await tx.dailyPlayerState.update({ where: { userId_dailySetId: { userId: identity.userId, dailySetId: set.id } }, data: { mysterySolvedAt: now, mysteryBonus: bonus, revision: { increment: 1 } } });
        const event = await tx.awardEvent.create({ data: { userId: identity.userId, seasonId: season.seasonId, dailySetId: set.id, sourceType: 'MYSTERY', sourceId: guess.id, baseAmount: bonus, totalAmount: bonus, createdAt: now } });
        const notes = splitIntoBanknotes(bonus);
        if (notes.length) await tx.banknote.createMany({ data: notes.map((denomination, index) => ({ awardEventId: event.id, ordinal: index + 1, userId: identity.userId, seasonId: season.seasonId, denomination, earnedAt: now })) });
        await tx.seasonTotal.upsert({ where: { userId_seasonId: { userId: identity.userId, seasonId: season.seasonId } }, create: { userId: identity.userId, seasonId: season.seasonId, totalAmount: bonus, completedCount: 0 }, update: { totalAmount: { increment: bonus } } });
      }
      return { correct, reward: bonus, solved: correct, revealedCount: correct ? tileCount : revealed, answer: correct ? config.puzzle.answer : null, explanation: correct ? config.puzzle.explanation : null, revision: state.revision + 1, replay: false };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const code = (error as Error).message;
    const wait = code.startsWith('GUESS_COOLDOWN:') ? code.split(':')[1] : undefined;
    const errorCode = wait ? 'GUESS_COOLDOWN' : code;
    const conflict = ['GUESS_TOO_EARLY', 'GUESS_DURING_ATTEMPT', 'ALREADY_SOLVED', 'DAY_CLOSED', 'IDEMPOTENCY_CONFLICT'].includes(errorCode);
    return NextResponse.json({ error: errorCode }, { status: wait ? 429 : conflict ? 409 : errorCode === 'DAY_NOT_CONFIGURED' ? 404 : 422, headers: { 'Cache-Control': 'private, no-store', ...(wait ? { 'Retry-After': wait } : {}) } });
  }
}
