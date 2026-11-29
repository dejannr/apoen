import IconLink from '@/components/ui/icon-link';
import DenominationImage from '@/components/denomination-image';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/server/auth';
import { db } from '@/server/db';
import { monthBounds } from '@/server/calendar';

export const dynamic = 'force-dynamic';

const denominations = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
const money = new Intl.NumberFormat('sr-Latn-RS');

export default async function Bank() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect('/login');

  const { year, month } = monthBounds();
  const userId = (session.user as { id: string }).id;
  const season = await db.season.findFirst({ where: { year, month, status: 'PUBLISHED' } });
  const [total, notes, history] = await Promise.all([
    season ? db.seasonTotal.findUnique({ where: { userId_seasonId: { userId, seasonId: season.id } } }) : null,
    season ? db.banknote.groupBy({ by: ['denomination'], where: { seasonId: season.id, userId }, _count: { _all: true } }) : [],
    db.season.findMany({
      where: { status: 'CLOSED' },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
      include: {
        totals: { where: { userId } },
        banknotes: { where: { userId }, select: { denomination: true } },
      },
    }),
  ]);
  const totalNotes = notes.reduce((sum, note) => sum + note._count._all, 0);

  return <main>
    <IconLink href="/">Početna</IconLink>
    <h1>Moja banka</h1>
    <p className="eyebrow">VIRTUELNI DINARI · {month}/{year}</p>
    <div className="banktotal">{money.format(total?.totalAmount ?? 0)} <span>RSD</span></div>
    <p>{totalNotes} pojedinačnih novčanica</p>

    <div className="denoms" aria-label="Novčanice po apoenima">
      {denominations.map((denomination) => {
        const count = notes.find((note) => note.denomination === denomination)?._count._all ?? 0;
        return <article className="banknote-card" key={denomination}>
          <DenominationImage amount={denomination} sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" />
          <span className="denomination-count">× {count}</span>
        </article>;
      })}
    </div>

    <section className="panel">
      <h2>Istorija banaka</h2>
      {history.length ? history.map((seasonHistory) => <p key={seasonHistory.id}>
        {seasonHistory.month}/{seasonHistory.year} · {money.format(seasonHistory.totals[0]?.totalAmount ?? 0)} RSD · {seasonHistory.banknotes.length} novčanica
      </p>) : <p>Prethodne sezone pojaviće se ovde po zatvaranju.</p>}
    </section>
  </main>;
}
