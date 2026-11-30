import IconLink from '@/components/ui/icon-link';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/server/auth';
import { db } from '@/server/db';

export const dynamic = 'force-dynamic';

const money = new Intl.NumberFormat('sr-Latn-RS');
const months = ['januar', 'februar', 'mart', 'april', 'maj', 'jun', 'jul', 'avgust', 'septembar', 'oktobar', 'novembar', 'decembar'];
const denominations = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000];

export default async function BankHistory() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect('/login');

  const userId = (session.user as { id: string }).id;
  const seasons = await db.season.findMany({
    where: { status: 'CLOSED', OR: [{ totals: { some: { userId } } }, { banknotes: { some: { userId } } }] },
    orderBy: [{ year: 'desc' }, { month: 'desc' }],
    include: {
      totals: { where: { userId }, select: { totalAmount: true, finalRank: true } },
      banknotes: {
        where: { userId },
        select: {
          denomination: true,
          attempt: { select: { challenge: { select: { dailySet: { select: { playDate: true } } } } } },
          puzzleGuess: { select: { dailySet: { select: { playDate: true } } } },
        },
      },
    },
  });

  const history = seasons.map((season) => {
    const noteCounts = new Map<number, number>();
    const dailyTotals = new Map<string, { amount: number; notes: number }>();
    for (const note of season.banknotes) {
      noteCounts.set(note.denomination, (noteCounts.get(note.denomination) ?? 0) + 1);
      const date = (note.attempt?.challenge.dailySet.playDate ?? note.puzzleGuess?.dailySet.playDate)?.toISOString().slice(0, 10);
      if (!date) continue;
      const day = dailyTotals.get(date) ?? { amount: 0, notes: 0 };
      day.amount += note.denomination;
      day.notes++;
      dailyTotals.set(date, day);
    }
    return {
      id: season.id,
      label: `${months[season.month - 1]} ${season.year}`,
      theme: season.collectibleTheme,
      total: season.totals[0]?.totalAmount ?? 0,
      rank: season.totals[0]?.finalRank ?? null,
      totalNotes: season.banknotes.length,
      notesByDenomination: denominations.map((denomination) => ({ denomination, count: noteCounts.get(denomination) ?? 0 })).filter((note) => note.count > 0),
      days: [...dailyTotals.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([date, day]) => ({ date, ...day })),
    };
  });

  return <main className="bank-history-page">
    <IconLink href="/banka">Moja banka</IconLink>
    <header className="bank-history-intro">
      <p className="eyebrow">PRETHODNI MESECI</p>
      <h1>Istorija banke</h1>
      <p>Pregled novčanica i osvojenog iznosa po završenim sezonama.</p>
    </header>

    {history.length ? <div className="bank-history-list">
      {history.map((season) => <article className="panel bank-history-card" key={season.id}>
        <div className="bank-history-heading">
          <div><p className="eyebrow">{season.label}</p><h2>{season.theme}</h2></div>
          <strong>{money.format(season.total)} <span>RSD</span></strong>
        </div>
        <p className="bank-history-meta">{season.totalNotes} novčanica{season.rank ? ` · konačni plasman #${season.rank}` : ''}</p>
        {season.notesByDenomination.length > 0 && <div className="bank-history-denominations">
          {season.notesByDenomination.map((note) => <span key={note.denomination}>{money.format(note.denomination)} RSD × {note.count}</span>)}
        </div>}
        {season.days.length > 0 && <details className="bank-history-days">
          <summary>Dnevni pregled</summary>
          <ul>{season.days.map((day) => <li key={day.date}><span>{day.date}</span><strong>{money.format(day.amount)} RSD</strong><small>{day.notes} novčanica</small></li>)}</ul>
        </details>}
      </article>)}
    </div> : <div className="panel bank-history-empty"><h2>Još nema istorije</h2><p>Zatvorene sezone u kojima si osvojio novčanice pojaviće se ovde.</p></div>}
  </main>;
}
