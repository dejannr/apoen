'use client';

import IconLink from '@/components/ui/icon-link';
import Link from 'next/link';
import { useEffect, useState } from 'react';

type Scope = 'country' | 'city';
type LeaderRow = { nickname: string; total_amount: number; rank: number; isMe: boolean };
type Leaderboard = {
  season: { year: number; month: number } | null;
  scope: Scope;
  city: string | null;
  requiresCity: boolean;
  rows: LeaderRow[];
  me: { nickname: string; totalAmount: number; rank: number } | null;
  gap: number | null;
  asOf: string;
  totalRows: number;
  page: number;
  pageSize: number;
};

const money = new Intl.NumberFormat('sr-Latn-RS');
const month = new Intl.DateTimeFormat('sr-Latn-RS', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function amount(value: number) { return `${money.format(value)} RSD`; }

export default function Leaderboard() {
  const [scope, setScope] = useState<Scope>('country');
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<Leaderboard | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void fetch(`/api/leaderboard?scope=${scope}&page=${page}`, { cache: 'no-store' }).then(async (response) => {
      if (!response.ok) throw new Error('Rang-lista trenutno nije dostupna. Pokušaj ponovo.');
      return response.json() as Promise<Leaderboard>;
    }).then((result) => { if (active) setData(result); }).catch((reason: Error) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [scope, page, refresh]);

  function chooseScope(next: Scope) { setScope(next); setPage(1); setData(null); setError(''); }
  function choosePage(next: number) { setPage(next); setData(null); setError(''); }
  function retry() { setError(''); setData(null); setRefresh((current) => current + 1); }

  const start = data && data.totalRows ? (data.page - 1) * data.pageSize + 1 : 0;
  const end = data ? Math.min(data.page * data.pageSize, data.totalRows) : 0;
  const podium = data?.page === 1 ? data.rows.slice(0, 3) : [];
  const remainingRows = data?.page === 1 ? data.rows.slice(3) : data?.rows ?? [];
  const title = scope === 'city' ? (data?.city ?? 'Moj grad') : 'Cela Srbija';
  const playerLabel = (count: number) => {
    return count % 10 === 1 && count % 100 !== 11 ? 'igrač' : 'igrača';
  };

  return <main className="leaderboard-page">
    <header className="leaderboard-intro">
      <p className="eyebrow">TAKMIČENJE</p>
      <h1>Rang-lista</h1>
      <p>Prati svoj plasman i uporedi rezultat sa igračima iz cele Srbije ili svog grada.</p>
    </header>

    <div className="leaderboard-toolbar">
      <div className="leaderboard-scopes" role="group" aria-label="Izaberi rang-listu">
        <button type="button" aria-pressed={scope === 'country'} className={scope === 'country' ? 'is-active' : ''} onClick={() => chooseScope('country')}>Cela Srbija</button>
        <button type="button" aria-pressed={scope === 'city'} className={scope === 'city' ? 'is-active' : ''} onClick={() => chooseScope('city')}>Moj grad</button>
      </div>
      {data?.season && <div className="leaderboard-season"><span>Sezona</span><strong>{month.format(new Date(Date.UTC(data.season.year, data.season.month - 1, 1)))}</strong></div>}
    </div>

    {error && <section className="leaderboard-state" role="alert"><p>{error}</p><button className="button secondary" onClick={retry}>Pokušaj ponovo</button></section>}
    {!data && !error && <section className="leaderboard-state" aria-live="polite"><span className="leaderboard-loader" aria-hidden="true" /><p>Učitavamo rang-listu…</p></section>}

    {data && !data.season && <section className="leaderboard-state"><span className="leaderboard-state-mark" aria-hidden="true">—</span><h2>Sezona još nije otvorena</h2><p>Rezultati će se pojaviti ovde kada počne nova sezona.</p></section>}

    {data?.season && data.requiresCity && <section className="leaderboard-state leaderboard-city-state"><span className="leaderboard-state-mark" aria-hidden="true">⌖</span><h2>Dodaj grad na profil</h2><p>Izaberi grad na svom profilu da bi video gradsku rang-listu.</p><IconLink className="button" direction="forward" href="/profil">Podesi grad</IconLink></section>}

    {data?.season && !data.requiresCity && <>
      {data.me && <section className="leaderboard-you" aria-label="Tvoj rezultat">
        <div className="leaderboard-you-copy"><span>TVOJ PLASMAN <i>·</i> {title.toLocaleUpperCase('sr-Latn-RS')}</span><strong>#{data.me.rank}</strong><small>{data.me.nickname}</small></div>
        <div className="leaderboard-you-total"><span>Ukupno u sezoni</span><strong>{amount(data.me.totalAmount)}</strong>{data.gap !== null && <small>{data.gap === 0 ? 'Isti si sa sledećim mestom' : `Još ${amount(data.gap)} do višeg plasmana`}</small>}</div>
      </section>}

      {data.totalRows === 0 ? <section className="leaderboard-state"><span className="leaderboard-state-mark" aria-hidden="true">0</span><h2>Još nema rezultata</h2><p>Odigraj kviz i tvoj rezultat će se pojaviti na ovoj listi.</p></section> : <>
        {podium.length > 0 && <section className="leaderboard-podium" aria-label="Prva tri mesta">
          {podium.map((row) => <article key={row.nickname} className={`leaderboard-podium-card place-${row.rank}${row.isMe ? ' is-me' : ''}`}>
            <span className="leaderboard-medal">{row.rank === 1 ? '1. MESTO' : row.rank === 2 ? '2. MESTO' : '3. MESTO'}</span>
            <strong className="leaderboard-podium-rank">{row.rank}</strong>
            <b className="leaderboard-player-name"><Link className="leaderboard-profile-link" href={`/igrac/${encodeURIComponent(row.nickname)}`}>{row.nickname}</Link>{row.isMe && <span>ti</span>}</b>
            <small>{amount(row.total_amount)}</small>
          </article>)}
        </section>}

        <section className="leaderboard-table" aria-label={`Rang-lista: ${title}`}>
          <div className="leaderboard-table-heading"><div><h2>{title}</h2><p>{data.totalRows} {playerLabel(data.totalRows)} na listi</p></div><span>{start}–{end} od {data.totalRows}</span></div>
          <ol className="leaderboard-rows" start={data.page === 1 ? 4 : start}>
            {remainingRows.map((row) => <li key={row.nickname} className={row.isMe ? 'is-me' : ''} aria-current={row.isMe ? 'true' : undefined}>
              <span className="leaderboard-row-rank">{row.rank}</span>
              <span className="leaderboard-row-name"><Link className="leaderboard-profile-link" href={`/igrac/${encodeURIComponent(row.nickname)}`}>{row.nickname}</Link>{row.isMe && <small>TI</small>}</span>
              <strong>{amount(row.total_amount)}</strong>
            </li>)}
          </ol>
          {remainingRows.length === 0 && data.page === 1 && <p className="leaderboard-list-note">Prikazana su sva mesta.</p>}
        </section>

        {data.totalRows > data.pageSize && <nav className="leaderboard-pagination" aria-label="Stranice rang-liste">
          <button className="button secondary" disabled={data.page <= 1} onClick={() => choosePage(data.page - 1)}>← Prethodna</button>
          <span>Stranica <strong>{data.page}</strong></span>
          <button className="button secondary" disabled={data.page * data.pageSize >= data.totalRows} onClick={() => choosePage(data.page + 1)}>Sledeća →</button>
        </nav>}
      </>}
      <p className="leaderboard-updated">Osveženo {new Intl.DateTimeFormat('sr-Latn-RS', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Belgrade' }).format(new Date(data.asOf))}</p>
    </>}
  </main>;
}
