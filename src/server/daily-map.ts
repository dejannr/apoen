import { createHash } from 'node:crypto';
import type { Mode } from '@prisma/client';
import { db } from '@/server/db';
import { belgradeDate } from '@/server/calendar';
import { publicRewardLadder } from '@/domain/reward-ladder';

export const DEFAULT_DAILY_RULES = {
  jokerLimit: 1,
  jokerMultiplier: 2,
  mysteryBonusByCompleted: [20_000, 17_500, 15_000, 12_500, 10_000, 7_500, 5_000, 2_500],
  guessCooldownSeconds: 5,
  tileRows: 8,
  tileColumns: 10,
  territoryBands: [
    { minBasisPoints: 0, color: '#702F35', label: 'Bez nagrade' },
    { minBasisPoints: 1, color: '#AC594D', label: 'Nizak rezultat' },
    { minBasisPoints: 4000, color: '#035072', label: 'Dobar rezultat' },
    { minBasisPoints: 8000, color: '#522871', label: 'Odličan rezultat' },
  ],
} as const;

export function dailyRules(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return DEFAULT_DAILY_RULES;
  const rules = snapshot as Partial<typeof DEFAULT_DAILY_RULES>;
  return {
    ...DEFAULT_DAILY_RULES,
    ...rules,
    // The product rule is now fixed at 2×, including already-published set snapshots.
    jokerMultiplier: 2,
    mysteryBonusByCompleted: Array.isArray(rules.mysteryBonusByCompleted) ? rules.mysteryBonusByCompleted : [...DEFAULT_DAILY_RULES.mysteryBonusByCompleted],
    territoryBands: Array.isArray(rules.territoryBands) ? rules.territoryBands : [...DEFAULT_DAILY_RULES.territoryBands],
  };
}

export function answerKey(value: string) {
  const cyrillic: Record<string, string> = { а:'a',б:'b',в:'v',г:'g',д:'d',ђ:'dj',е:'e',ж:'z',з:'z',и:'i',ј:'j',к:'k',л:'l',љ:'lj',м:'m',н:'n',њ:'nj',о:'o',п:'p',р:'r',с:'s',т:'t',ћ:'c',у:'u',ф:'f',х:'h',ц:'c',ч:'c',џ:'dz',ш:'s' };
  return [...value.normalize('NFKC').toLocaleLowerCase('sr')].map((character) => cyrillic[character] ?? character).join('').replace(/đ/g, 'dj').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

export function tilePermutation(length: number, stored?: unknown, seed = ''): number[] {
  if (Array.isArray(stored) && stored.length === length && stored.every((n) => Number.isInteger(n) && n >= 0 && n < length) && new Set(stored).size === length) return stored as number[];
  return Array.from({ length }, (_, index) => ({ index, key: createHash('sha256').update(`${seed}:${index}`).digest('hex') })).sort((a, b) => a.key.localeCompare(b.key)).map((entry) => entry.index);
}

export function revealedTileCount(baseEarned: number, dailyBaseMax: number, tileCount: number) {
  if (dailyBaseMax <= 0 || baseEarned <= 0 || tileCount <= 0) return 0;
  return Math.min(tileCount, Math.floor(baseEarned * tileCount / dailyBaseMax));
}

export function mysteryBonusForCompleted(completedCount: number, ladder: readonly number[]) {
  if (!ladder.length) return 0;
  const index = Math.min(Math.max(0, completedCount - 1), ladder.length - 1);
  return ladder[index] ?? 0;
}

export function hasDayClosed(date: string, today = belgradeDate()) {
  return date < today;
}

export function splitIntoBanknotes(amount: number) {
  const denominations = [5000, 2000, 1000, 500, 200, 100, 50, 20, 10];
  const notes: number[] = [];
  let left = amount;
  for (const denomination of denominations) {
    while (left >= denomination) { notes.push(denomination); left -= denomination; }
  }
  if (left !== 0) throw new Error('INVALID_AWARD_AMOUNT');
  return notes;
}

export async function getDailyMap(userId: string, date = belgradeDate()) {
  const playDate = new Date(`${date}T00:00:00.000Z`);
  const set = await db.dailySet.findFirst({
    where: { playDate, status: 'PUBLISHED', season: { status: { in: ['PUBLISHED', 'CLOSED'] } }, mapVersionId: { not: null } },
    include: {
      mapVersion: { include: { territories: { orderBy: { displayOrder: 'asc' } } } },
      season: { select: { id: true, year: true, month: true } },
      challenges: { orderBy: { position: 'asc' }, include: {
        category: { select: { name: true } }, options: { select: { id: true, numericValue: true, orderRank: true, correctFlag: true } },
        territoryAssignment: { include: { territory: true } },
        attempts: { where: { userId }, select: { id: true, status: true, finalReward: true, totalAward: true, baseAward: true, jokerUsed: true, jokerMultiplier: true, finishedAt: true } },
      } },
      puzzle: { include: { tiles: { select: { id: true, tileIndex: true } } } },
      playerStates: { where: { userId } },
      puzzleGuesses: { where: { userId }, orderBy: { attemptedAt: 'desc' }, take: 1 },
    },
  });
  if (!set?.mapVersion) return null;
  const rules = dailyRules(set.rulesSnapshot);
  const allAttempts = set.challenges.flatMap((challenge) => challenge.attempts);
  let state = set.playerStates[0];
  const terminal = (status: string) => status !== 'ACTIVE';
  const completed = allAttempts.filter((attempt) => terminal(attempt.status));
  const completedCount = completed.length;
  const baseEarned = completed.reduce((total, attempt) => total + (attempt.baseAward ?? attempt.finalReward ?? 0), 0);
  const totalEarned = completed.reduce((total, attempt) => total + (attempt.totalAward ?? ((attempt.finalReward ?? 0) * (attempt.jokerUsed ? attempt.jokerMultiplier : 1))), 0) + (state?.mysteryBonus ?? 0);
  const activeAttempt = allAttempts.find((attempt) => attempt.status === 'ACTIVE') ?? null;
  const maxByChallenge = new Map(set.challenges.map((challenge) => {
    const ladder = publicRewardLadder(challenge.mode, challenge.rewardRules as never) as unknown as { amount?: number; reward?: number }[];
    const maxAward = ladder.reduce((max, step) => Math.max(max, step.amount ?? step.reward ?? 0), 0);
    return [challenge.id, maxAward];
  }));
  const dailyBaseMax = set.challenges.reduce((total, challenge) => total + (maxByChallenge.get(challenge.id) ?? 0), 0);
  const tilesTotal = set.puzzle ? set.puzzle.tileRows * set.puzzle.tileColumns : 0;
  const guesses = set.puzzleGuesses;
  const solved = Boolean(state?.mysterySolvedAt || guesses[0]?.isCorrect);
  const dayClosed = hasDayClosed(date);
  const revealCount = solved || dayClosed ? tilesTotal : revealedTileCount(baseEarned, dailyBaseMax, tilesTotal);
  const order = tilePermutation(tilesTotal, set.puzzle?.revealOrder, set.id);
  const visibleIndices = new Set(order.slice(0, revealCount));
  const tiles = (set.puzzle?.tiles ?? []).filter((tile) => visibleIndices.has(tile.tileIndex)).map((tile) => ({ index: tile.tileIndex, url: `/api/daily/mystery/tiles/${tile.id}` }));
  const latestGuess = guesses[0];
  const nextBonus = mysteryBonusForCompleted(completedCount, rules.mysteryBonusByCompleted);
  const territories = set.mapVersion.territories.map((territory) => {
    const challenge = set.challenges.find((item) => item.territoryAssignment?.territoryId === territory.id);
    if (!challenge) return { id: territory.id, cityName: territory.cityName, areaLabel: territory.areaLabel, latitude: Number(territory.latitude), longitude: Number(territory.longitude), geometry: territory.geometry, status: 'UNAVAILABLE' as const, basisPoints: 0, color: '#737985', label: 'Nije dodeljeno', baseAward: null, reward: null, jokerUsed: false, challenge: null };
    const attempt = challenge.attempts[0];
    const isDone = Boolean(attempt && terminal(attempt.status));
    const base = isDone ? attempt?.baseAward ?? attempt?.finalReward ?? 0 : 0;
    const max = maxByChallenge.get(challenge.id) ?? 0;
    const bp = max > 0 && base > 0 ? Math.max(1, Math.min(10000, Math.floor(base * 10000 / max))) : 0;
    let band: { color: string; label: string } = { color: '#737985', label: 'Neodigrano' };
    if (attempt?.status === 'ACTIVE') band = { color: '#f4f0e6', label: 'U toku' };
    else if (isDone) {
      band = { color: rules.territoryBands[0]?.color ?? '#702F35', label: rules.territoryBands[0]?.label ?? 'Bez nagrade' };
      if (base > 0) for (const candidate of rules.territoryBands) if (bp >= candidate.minBasisPoints) band = candidate;
    }
    return {
      id: territory.id, cityName: territory.cityName, areaLabel: territory.areaLabel,
      latitude: Number(territory.latitude), longitude: Number(territory.longitude), geometry: territory.geometry,
      status: attempt?.status === 'ACTIVE' ? 'ACTIVE' as const : isDone ? 'COMPLETED' as const : 'UNPLAYED' as const,
      basisPoints: bp, color: band.color, label: band.label, reward: isDone ? attempt?.totalAward ?? (base * (attempt?.jokerUsed ? attempt.jokerMultiplier : 1)) : null,
      jokerUsed: Boolean(isDone && attempt?.jokerUsed),
      baseAward: isDone ? base : null, maxBaseAward: max, attemptId: attempt?.id ?? null,
      challenge: { id: challenge.id, position: challenge.position, title: challenge.title, mode: challenge.mode, category: challenge.category.name, timeLimitSec: challenge.timeLimitSec, maxBaseAward: max, possibleRewards: publicRewardLadder(challenge.mode, challenge.rewardRules as never) },
    };
  });
  const nextBonusAfterOneMore = mysteryBonusForCompleted(completedCount + 1, rules.mysteryBonusByCompleted);
  return {
    playDate: date, map: { version: set.mapVersion.version, outlineGeoJson: set.mapVersion.outlineGeoJson, attribution: set.mapVersion.attribution, territories },
    progress: { completedCount, totalChallenges: 8, baseEarned, totalEarned, dailyBaseMax, territoriesWithReward: territories.filter((territory) => territory.status === 'COMPLETED' && (territory.baseAward ?? 0) > 0).length, activeAttemptId: activeAttempt?.id ?? null, revision: state?.revision ?? 0 },
    joker: { usedCount: state?.jokerUsedCount ?? Number(Boolean(state?.jokerUsedAt)), limit: rules.jokerLimit, multiplier: rules.jokerMultiplier },
    historical: dayClosed,
    mystery: set.puzzle ? { rows: set.puzzle.tileRows, columns: set.puzzle.tileColumns, tileCount: tilesTotal, revealedCount: revealCount, tiles, solved, canGuess: date === belgradeDate() && completedCount > 0 && !activeAttempt && !solved, nextBonus, nextBonusAfterOneMore, reward: state?.mysteryBonus ?? (latestGuess?.isCorrect ? latestGuess.bonusAward || latestGuess.reward : 0), answer: solved || dayClosed ? set.puzzle.answer : null, explanation: solved || dayClosed ? set.puzzle.explanation : null, lastGuessCorrect: latestGuess?.isCorrect ?? null } : null,
    activeAttemptId: activeAttempt?.id ?? null,
    rules: { guessCooldownSeconds: rules.guessCooldownSeconds },
  };
}

export function challengeMaxAward(mode: string, rewardRules: unknown) {
  const ladder = publicRewardLadder(mode as Mode, rewardRules as never) as unknown as { amount?: number; reward?: number }[];
  return ladder.reduce((max, step) => Math.max(max, step.amount ?? step.reward ?? 0), 0);
}
