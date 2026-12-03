import Link from 'next/link';
import DashboardQuizCard from '@/components/dashboard-quiz-card';
import BankVault3D from '@/components/bank-vault-3d';
import { Coins01, Image01, Trophy01 } from '@untitledui/icons';
import { db } from '@/server/db';
import { monthBounds, belgradeDate } from '@/server/calendar';

export const dynamic = 'force-dynamic';
const money = (n: number) => new Intl.NumberFormat('sr-Latn-RS').format(n);
const denominations = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
const denominationColors: Record<number, string> = {
  10: '#d9ae33', 20: '#359565', 50: '#8661a8', 100: '#477dc5', 200: '#cf7544',
  500: '#319a9a', 1000: '#bd5b62', 2000: '#8aa341', 5000: '#70539a',
};

export default async function DashboardHome({ user }: { user: { id: string; name?: string | null; role?: string } | null }) {
  const today = belgradeDate();
  const { year, month } = monthBounds();
  const season = await db.season.findFirst({ where: { year, month, status: 'PUBLISHED' }, include: { tiers: { include: { asset: { select: { id: true } } }, orderBy: { thresholdAmount: 'asc' } } } });
  const [totalRecord, groupedNotes] = await Promise.all([
    user && season ? db.seasonTotal.findUnique({ where: { userId_seasonId: { userId: user.id, seasonId: season.id } } }) : null,
    user && season ? db.banknote.groupBy({ by: ['denomination'], where: { seasonId: season.id, userId: user.id }, _count: { _all: true } }) : [],
  ]);
  const total = totalRecord?.totalAmount ?? 0;
  const rank = user && season ? await db.seasonTotal.count({ where: { seasonId: season.id, totalAmount: { gt: total }, user: { isGuest: false, status: 'ACTIVE' } } }) + 1 : null;
  const notesByDenomination = new Map(groupedNotes.map(note => [note.denomination, note._count._all]));
  const current = season?.tiers.filter((tier) => tier.thresholdAmount <= total).at(-1);
  const next = season?.tiers.find((tier) => tier.thresholdAmount > total);
  const set = season ? await db.dailySet.findFirst({ where: { seasonId: season.id, playDate: new Date(`${today}T00:00:00.000Z`), status: 'PUBLISHED' }, select: { id: true } }) : null;

  return <main>
    <p className="eyebrow">{today} · DNEVNI KVIZ</p>
    <DashboardQuizCard available={Boolean(set)} authenticated={Boolean(user)} />
    <div className="cards dashboard-cards">
      <Link className="home-card dashboard-bank-card" href="/banka"><span className="home-card-label"><Coins01 className="ui-icon" aria-hidden="true" />MOJA BANKA</span><strong className={!user ? 'home-card-cta' : undefined}>{user ? `${money(total)} RSD` : 'Otvori banku'}</strong><small>{user ? 'virtuelni dinari' : 'potrebna je prijava'}</small><BankVault3D preview piles={denominations.map(denomination => ({ denomination, count: notesByDenomination.get(denomination) ?? 0, color: denominationColors[denomination] }))} /></Link>
      <Link className="home-card dashboard-side-card dashboard-collection-card" href="/kolekcija"><span className="home-card-label"><Image01 className="ui-icon" aria-hidden="true" />MOJA KOLEKCIJA</span><strong className={!user ? 'home-card-cta' : undefined}>{user ? current?.tierName ?? 'Još nema predmeta' : 'Otvori kolekciju'}</strong><small>{user ? season?.collectibleTheme ?? 'Osvojeni predmeti' : 'potrebna je prijava'}</small></Link>
      <Link className="home-card dashboard-side-card dashboard-leaderboard-card" href="/rang-lista"><span className="home-card-label"><Trophy01 className="ui-icon" aria-hidden="true" />RANG-LISTA</span><strong className={!rank ? 'home-card-cta' : undefined}>{rank ? `#${rank}` : 'Pogledaj plasman'}</strong><small>{user && season ? 'tvoj mesečni plasman' : 'mesečni plasman igrača'}</small></Link>
    </div>
    {user && next && <p className="muted">Do nivoa „{next.tierName}” nedostaje {money(next.thresholdAmount - total)} RSD.</p>}
  </main>;
}
