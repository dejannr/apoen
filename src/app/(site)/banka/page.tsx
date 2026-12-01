import DenominationImage from '@/components/denomination-image';
import Link from 'next/link';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import type { CSSProperties } from 'react';
import { authOptions } from '@/server/auth';
import { db } from '@/server/db';
import { monthBounds } from '@/server/calendar';

export const dynamic = 'force-dynamic';

const denominations = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
const money = new Intl.NumberFormat('sr-Latn-RS');
const denominationColors: Record<number, string> = {
  10: '#d9ae33',
  20: '#359565',
  50: '#8661a8',
  100: '#477dc5',
  200: '#cf7544',
  500: '#319a9a',
  1000: '#bd5b62',
  2000: '#8aa341',
  5000: '#70539a',
};

function noteWord(count: number) {
  const lastTwo = count % 100;
  const last = count % 10;
  if (lastTwo >= 11 && lastTwo <= 14) return 'novčanica';
  if (last === 1) return 'novčanica';
  if (last >= 2 && last <= 4) return 'novčanice';
  return 'novčanica';
}

export default async function Bank() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect('/login');

  const { year, month } = monthBounds();
  const userId = (session.user as { id: string }).id;
  const season = await db.season.findFirst({ where: { year, month, status: 'PUBLISHED' } });
  const [total, groupedNotes] = await Promise.all([
    season ? db.seasonTotal.findUnique({ where: { userId_seasonId: { userId, seasonId: season.id } } }) : null,
    season ? db.banknote.groupBy({ by: ['denomination'], where: { seasonId: season.id, userId }, _count: { _all: true } }) : [],
  ]);
  const notesByDenomination = new Map(groupedNotes.map((note) => [note.denomination, note._count._all]));
  const totalNotes = groupedNotes.reduce((sum, note) => sum + note._count._all, 0);

  return <main className="bank-vault-page">
    <header className="bank-page-heading">
      <p className="eyebrow">VIRTUELNI DINARI · {month}/{year}</p>
      <h1>Moja banka</h1>
      <p>Novčanice su složene u odvojene kamare po apoenima.</p>
    </header>

    <section className="bank-summary" aria-label="Ukupno stanje banke">
      <div className="bank-summary-total">
        <span>UKUPNO U SEFU</span>
        <strong>{money.format(total?.totalAmount ?? 0)} <small>RSD</small></strong>
      </div>
      <div className="bank-summary-count">
        <span>POJEDINAČNE NOVČANICE</span>
        <strong>{money.format(totalNotes)}</strong>
      </div>
    </section>

    <section className="bank-vault" aria-labelledby="bank-vault-title">
      <header className="bank-vault-heading">
        <div><p className="eyebrow">RASPORED PO VREDNOSTI</p><h2 id="bank-vault-title">Kamare novčanica</h2></div>
        <p>Svaki apoen ima svoje mesto u sefu.</p>
      </header>

      <div className="banknote-pile-grid">
        {denominations.map((denomination) => {
          const count = notesByDenomination.get(denomination) ?? 0;
          const pileValue = count * denomination;
          const stackDepth = Math.min(52, Math.max(3, Math.round(count * 0.35)));
          const stackStyle = {
            '--stack-depth': `${stackDepth}px`,
            '--stack-color': denominationColors[denomination],
          } as CSSProperties;

          return <article className="banknote-pile-card" key={denomination} style={stackStyle}>
            <header className="banknote-pile-header">
              <div className="banknote-pile-title"><span aria-hidden="true" /><h3>{money.format(denomination)} RSD</h3></div>
              <span className="banknote-pile-count">× {money.format(count)}</span>
            </header>

            <div className={`banknote-pile-stage${count === 0 ? ' is-empty' : ''}`}>
              {count > 0 ? <div className="banknote-stack-model" role="img" aria-label={`Kamara od ${money.format(count)} ${noteWord(count)}, apoen ${money.format(denomination)} dinara. Prikazano je lice novčanice i obojene bočne ivice.`}>
                <div className="banknote-stack-front-edge" aria-hidden="true" />
                <div className="banknote-stack-right-edge" aria-hidden="true" />
                <div className="banknote-stack-top">
                  <DenominationImage amount={denomination} alt={`Lice novčanice od ${money.format(denomination)} dinara`} sizes="(max-width: 560px) 84vw, (max-width: 900px) 39vw, 27vw" />
                </div>
              </div> : <div className="banknote-pile-empty"><span aria-hidden="true" /><small>Nema novčanica ovog apoena</small></div>}
            </div>

            <footer className="banknote-pile-footer">
              <span>Vrednost kamare</span>
              <strong>{money.format(pileValue)} <small>RSD</small></strong>
            </footer>
          </article>;
        })}
      </div>
    </section>

    <Link href="/banka/istorija" className="bank-history-button">Istorija prethodnih meseci <span aria-hidden="true">→</span></Link>
  </main>;
}
