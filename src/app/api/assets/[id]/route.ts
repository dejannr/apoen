import { db } from '@/server/db';
import { resolvePlayIdentity } from '@/server/guest-play';
import { belgradeDate } from '@/server/calendar';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const asset = await db.mediaAsset.findFirst({
    where: { id, OR: [
      { tiers: { some: { season: { status: { in: ['PUBLISHED', 'CLOSED'] } } } } },
      { dailyPuzzles: { some: { dailySet: { status: 'PUBLISHED' } } } },
    ] },
    select: { bytes: true, mimeType: true, sha256: true, dailyPuzzles: { select: { dailySet: { select: { id: true, playDate: true } } } } },
  });
  if (!asset) return new Response(null, { status: 404 });
  const puzzleSet = asset.dailyPuzzles[0]?.dailySet;
  if (puzzleSet && puzzleSet.playDate.toISOString().slice(0, 10) >= belgradeDate()) {
    try {
      const identity = await resolvePlayIdentity(request);
      const state = await db.dailyPlayerState.findUnique({ where: { userId_dailySetId: { userId: identity.userId, dailySetId: puzzleSet.id } }, select: { mysterySolvedAt: true } });
      const guess = await db.dailyPuzzleGuess.findFirst({ where: { userId: identity.userId, dailySetId: puzzleSet.id, isCorrect: true }, select: { id: true } });
      if (!state?.mysterySolvedAt && !guess) return new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
    } catch { return new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } }); }
  }
  const privatePuzzle = Boolean(puzzleSet && puzzleSet.playDate.toISOString().slice(0, 10) >= belgradeDate());
  return new Response(Buffer.from(asset.bytes), { headers: {
    'Content-Type': asset.mimeType,
    'ETag': `"${asset.sha256}"`,
    'Cache-Control': privatePuzzle ? 'private, no-store' : 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  } });
}
