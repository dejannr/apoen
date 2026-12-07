import { db } from '@/server/db';
import { resolvePlayIdentity } from '@/server/guest-play';
import { belgradeDate } from '@/server/calendar';
import { getDailyMap } from '@/server/daily-map';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ tileId: string }> }) {
  const tileId = (await params).tileId;
  const tile = await db.dailyPuzzleTile.findUnique({
    where: { id: tileId },
    include: {
      puzzle: {
        include: {
          dailySet: {
            select: {
              id: true,
              playDate: true,
              status: true,
              season: { select: { status: true } },
            },
          },
        },
      },
    },
  });
  if (!tile || tile.puzzle.dailySet.status !== 'PUBLISHED' || tile.puzzle.dailySet.season.status !== 'PUBLISHED') return new Response(null, { status: 404 });
  const date = tile.puzzle.dailySet.playDate.toISOString().slice(0, 10);
  if (date > belgradeDate()) return new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  if (date < belgradeDate()) return new Response(Buffer.from(tile.bytes), { headers: { 'Content-Type': tile.mimeType, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
  let identity;
  try { identity = await resolvePlayIdentity(request); }
  catch { return new Response(null, { status: 404 }); }
  const state = await getDailyMap(identity.userId, date);
  if (!state?.mystery || !state.mystery.tiles.some((visible) => visible.url.endsWith(tileId))) return new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  return new Response(Buffer.from(tile.bytes), { headers: { 'Content-Type': tile.mimeType, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Authorization' } });
}
