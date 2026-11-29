'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Plus } from '@untitledui/icons';

type QuizRow = {
  id: string;
  playDate: string;
  status: string;
  editableAfterToday: boolean;
  dailyQuizComplete: boolean;
  puzzle: unknown | null;
  _count: { challenges: number };
};

const statusLabel: Record<string, string> = { DRAFT: 'U pripremi', PUBLISHED: 'Objavljen', CANCELLED: 'Otkazan' };

export default function DailySetTable() {
  const [rows, setRows] = useState<QuizRow[]>([]);
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/admin/sets').then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error('Lista kvizova nije dostupna.');
      setRows(Array.isArray(data) ? data : []);
    }).catch((reason) => setError(reason instanceof Error ? reason.message : 'Greška pri učitavanju kvizova.'))
      .finally(() => setLoading(false));
  }, []);

  const visibleRows = includeCancelled ? rows : rows.filter((row) => row.status !== 'CANCELLED');

  return <main className="admin-content">
    <header className="top"><Link href="/" className="brand">apoen</Link><Link className="icon-link" href="/"><ArrowLeft className="ui-icon" aria-hidden="true" />Početna</Link></header>
    <p className="eyebrow">ADMINISTRACIJA · DNEVNI KVIZOVI</p>
    <div className="admin-list-heading"><div><h1>Svi kvizovi</h1><p>Pregled dnevnih kvizova po datumu i statusu sadržaja.</p></div><Link className="button button-with-icon" href="/admin/sets/new"><Plus className="ui-icon" aria-hidden="true" />Novi kviz</Link></div>
    <section className="panel admin-table-panel">
      <div className="admin-table-tools"><span>{visibleRows.length} kvizova</span><label><input type="checkbox" checked={includeCancelled} onChange={(event) => setIncludeCancelled(event.target.checked)} /> Prikaži otkazane</label></div>
      {loading ? <p>Učitavam kvizove…</p> : error ? <p role="alert">{error}</p> : visibleRows.length === 0 ? <div className="admin-empty"><h2>Još nema kvizova</h2><p>Napravi prvi dnevni kviz. Možeš da ga sačuvaš i dopuniš kasnije.</p><Link href="/admin/sets/new" className="button">Napravi prvi kviz</Link></div> : <div className="admin-table-scroll"><table className="admin-quiz-table">
        <thead><tr><th>Datum</th><th>Status kviza</th><th>Sadržaj</th><th>Pitanja</th><th></th></tr></thead>
        <tbody>{visibleRows.map((row) => <tr key={row.id}>
          <td data-label="Datum"><strong>{row.playDate.slice(0, 10)}</strong></td>
          <td data-label="Status kviza"><span className={`admin-status admin-status-${row.status.toLowerCase()}`}>{statusLabel[row.status] ?? row.status}</span></td>
          <td data-label="Sadržaj"><span className={row.dailyQuizComplete ? 'completion complete' : 'completion incomplete'}>{row.dailyQuizComplete ? 'Potpun kviz' : 'Nepotpun kviz'}</span></td>
          <td data-label="Pitanja">{row._count.challenges}/8</td>
          <td className="admin-row-action"><Link className="icon-link icon-link-end" href={`/admin/sets/${row.id}`}>{row.status === 'DRAFT' && row.editableAfterToday ? 'Otvori i dopuni' : 'Pregledaj'}<ArrowRight className="ui-icon" aria-hidden="true" /></Link></td>
        </tr>)}</tbody>
      </table></div>}
    </section>
  </main>;
}
