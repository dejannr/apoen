'use client';

import { useEffect, useState } from 'react';
import { gameModeLabel } from '@/domain/game-copy';

type Stats = {
  users: number;
  activeAttempts: number;
  totalAttempts: number;
  publishedSets: number;
  draftSets: number;
  byMode: { mode: string; attempts: number; completed: number; timeouts: number; average_reward: number | null }[];
  denominations: { denomination: number; count: number }[];
};

const money = new Intl.NumberFormat('sr-Latn-RS');
const count = new Intl.NumberFormat('sr-Latn-RS');

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return <article className="admin-metric-card"><span>{label}</span><strong>{value}</strong><small>{hint}</small></article>;
}

export default function AdminStatistics() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void fetch('/api/admin/stats', { cache: 'no-store' }).then(async (response) => {
      if (!response.ok) throw new Error('Statistika trenutno nije dostupna.');
      return response.json() as Promise<Stats>;
    }).then((data) => { if (active) setStats(data); }).catch((reason: Error) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, []);

  return <main className="admin-content">
    <p className="eyebrow">PREGLED · REZULTATI</p>
    <h1>Statistika</h1>
    <p className="admin-intro">Sažetak naloga, kvizova i osvojenih novčanica u aplikaciji.</p>
    {error && <p role="alert" className="admin-message">{error}</p>}
    {!stats && !error && <section className="panel"><p>Učitavam statistiku…</p></section>}
    {stats && <>
      <div className="admin-stat-cards">
        <Metric label="Nalozi" value={count.format(stats.users)} hint="registrovani igrači" />
        <Metric label="Pokušaji" value={count.format(stats.totalAttempts)} hint={`${count.format(stats.activeAttempts)} trenutno aktivnih`} />
        <Metric label="Objavljeni kvizovi" value={count.format(stats.publishedSets)} hint={`${count.format(stats.draftSets)} nacrta`} />
        <Metric label="Vrste novčanica" value={count.format(stats.denominations.length)} hint="različiti apoeni u opticaju" />
      </div>

      <section className="panel admin-stat-panel">
        <div className="admin-panel-heading"><div><h2>Rezultati po formatu</h2><p>Broj pokušaja i prosečna nagrada za svaki format igre.</p></div></div>
        {stats.byMode.length === 0 ? <div className="admin-empty"><h3>Još nema pokušaja</h3><p>Rezultati će se pojaviti kada igrači završe pitanja.</p></div> : <div className="admin-table-scroll"><table className="admin-quiz-table admin-stat-table">
          <thead><tr><th>Format</th><th>Pokušaji</th><th>Završeni</th><th>Istekli</th><th>Prosečna nagrada</th></tr></thead>
          <tbody>{stats.byMode.map((row) => <tr key={row.mode}>
            <td data-label="Format"><strong>{gameModeLabel(row.mode)}</strong></td>
            <td data-label="Pokušaji">{count.format(row.attempts)}</td>
            <td data-label="Završeni">{count.format(row.completed)}</td>
            <td data-label="Istekli">{count.format(row.timeouts)}</td>
            <td data-label="Prosečna nagrada"><strong className="admin-table-amount">{money.format(Math.round(row.average_reward ?? 0))} RSD</strong></td>
          </tr>)}</tbody>
        </table></div>}
      </section>

      <section className="panel admin-stat-panel">
        <div className="admin-panel-heading"><div><h2>Raspodela novčanica</h2><p>Koliko je novčanica svakog apoena izdato igračima.</p></div></div>
        {stats.denominations.length === 0 ? <p className="admin-muted">Još nema osvojenih novčanica.</p> : <div className="admin-table-scroll"><table className="admin-quiz-table admin-stat-table denomination-table">
          <thead><tr><th>Apoen</th><th>Broj izdatih</th></tr></thead>
          <tbody>{stats.denominations.map((row) => <tr key={row.denomination}>
            <td data-label="Apoen"><strong className="admin-table-amount">{money.format(row.denomination)} RSD</strong></td>
            <td data-label="Broj izdatih">{count.format(row.count)}</td>
          </tr>)}</tbody>
        </table></div>}
      </section>
    </>}
  </main>;
}
