import { adminIdentity } from '@/server/admin';
import { db } from '@/server/db';
import PlayerDirectory from '@/components/admin/player-directory';

export const dynamic = 'force-dynamic';

export default async function AdminUsersPage() {
  const admin = await adminIdentity();
  if ('error' in admin) return <main><h1>Pristup odbijen</h1></main>;
  const players = await db.user.findMany({
    where: { isGuest: false },
    select: {
      id: true,
      nickname: true,
      city: true,
      status: true,
      role: true,
      createdAt: true,
      _count: { select: { attempts: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  return <PlayerDirectory initialPlayers={players} currentAdminId={admin.user.id} />;
}
