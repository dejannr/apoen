'use client';
import IconLink from '@/components/ui/icon-link';

import Link from 'next/link';
import { useEffect, useState } from 'react';

type Scope = 'country' | 'city';
type Leaderboard = {
  season: { year: number; month: number } | null;
  scope: Scope;
  city: string | null;
  requiresCity: boolean;
  rows: { nickname: string; total_amount: number; rank: number; isMe: boolean }[];
  me: { nickname: string; totalAmount: number; rank: number } | null;
  gap: number | null;
  asOf: string;
  totalRows: number;
  page: number;
  pageSize: number;
};
const money = new Intl.NumberFormat('sr-Latn-RS');

export default function Leaderboard() {
  const [scope, setScope] = useState<Scope>('country');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Leaderboard | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void fetch(`/api/leaderboard?scope=${scope}&page=${page}`, { cache: 'no-store' }).then(async (response) => {
      if (!response.ok) throw new Error('Rang-lista trenutno nije dostupna.');
      return response.json() as Promise<Leaderboard>;
    }).then((result) => { if (active) setData(result); }).catch((reason: Error) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [scope, page]);

  function chooseScope(next: Scope) { setScope(next); setPage(1); setData(null); setError(''); }
  function choosePage(next: number) { setPage(next); setData(null); setError(''); }

  return <main>
    <IconLink href="/">Početna</IconLink>
    <h1>Rang-lista</h1>
    <div className="rank-scopes" role="tablist" aria-label="Obuhvat rang-liste">
      <button role="tab" aria-selected={scope === 'country'} className={scope === 'country' ? 'button' : 'button secondary'} onClick={() => chooseScope('country')}>Cela Srbija</button>
      <button role="tab" aria-selected={scope === 'city'} className={scope === 'city' ? 'button' : 'button secondary'} onClick={() => chooseScope('city')}>Moj grad</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p>Učitavanje rang-liste…</p>}
    {data && <>
      <p>{data.season ? `${data.season.month}/${data.season.year}` : 'Sezona još nije objavljena'}{scope === 'city' && data.city ? ` · ${data.city}` : ''}</p>
      {data.requiresCity ? <section className="panel"><h2>Izaberi grad</h2><p>Grad još nije podešen na tvom profilu, pa ne možemo da prikažemo gradsku rang-listu.</p><IconLink className="button" direction="forward" href="/profil">Podesi grad</IconLink></section> : <>
        {data.me && <section className="panel" aria-label="Tvoj plasman">
          <strong>Tvoj plasman: #{data.me.rank}</strong>
          <p>{money.format(data.me.totalAmount)} RSD</p>
          <p>{data.gap == null ? 'Trenutno si na vrhu rang-liste.' : `Do sledećeg višeg zbira: ${money.format(data.gap)} RSD`}</p>
        </section>}
        <section className="panel" aria-label={scope === 'country' ? 'Rang-lista za celu Srbiju' : `Rang-lista za grad ${data.city ?? ''}`}>
          {data.rows.length === 0 ? <p>Nema rezultata za ovu sezonu.</p> : data.rows.map((row) => <div className="rankrow" key={row.nickname} aria-current={row.isMe ? 'true' : undefined}>
            <strong>#{row.rank}</strong><span>{row.nickname}{row.isMe ? ' (ti)' : ''}</span><b>{money.format(row.total_amount)} RSD</b>
          </div>)}
        </section>
        <nav className="controls" aria-label="Stranice rang-liste">
          <button className="button secondary" disabled={data.page <= 1} onClick={() => choosePage(data.page - 1)}>Prethodna</button>
          <span>Stranica {data.page} · {data.totalRows} igrača</span>
          <button className="button secondary" disabled={data.page * data.pageSize >= data.totalRows} onClick={() => choosePage(data.page + 1)}>Sledeća</button>
        </nav>
        <small>Stanje na {new Date(data.asOf).toLocaleString('sr-Latn-RS')}</small>
      </>}
    </>}
  </main>;
}
