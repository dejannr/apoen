'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ensurePlaySession, guestHeaders } from '@/client/guest-session';

type HistoryDay = { date: string; completedCount: number; baseEarned: number; totalEarned: number; mysterySolved: boolean };
const money = new Intl.NumberFormat('sr-Latn-RS');

function displayDate(value: string) {
  return new Intl.DateTimeFormat('sr-Latn-RS', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Belgrade' }).format(new Date(`${value}T12:00:00.000Z`));
}

export default function DailyMapHistory() {
  const [days, setDays] = useState<HistoryDay[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void ensurePlaySession().then(() => fetch('/api/daily/history', { headers: guestHeaders(), cache: 'no-store' })).then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(response.status === 410 ? 'Sesija gosta je istekla. Prijavi se da vidiš istoriju svojih kvizova.' : 'Istorija kvizova nije mogla da se učita.');
      if (!cancelled) setDays(result.days ?? []);
    }).catch((reason) => { if (!cancelled) setError((reason as Error).message); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  return <main className="daily-map-page daily-map-history-page">
    <header className="daily-map-topbar"><div><p className="eyebrow">DNEVNA IGRA</p><h1>Prethodni dani</h1></div><Link className="button secondary" href="/kviz">Nazad na mapu</Link></header>
    {loading ? <section className="panel"><p>Učitavamo prethodne kvizove…</p></section> : error ? <section className="panel"><p role="alert">{error}</p></section> : !days.length ? <section className="panel"><p>Još nema prethodnih dnevnih kvizova.</p></section> : <div className="daily-map-history-list">{days.map((day) => <article className="panel daily-map-history-card" key={day.date}>
      <div><p className="eyebrow">{displayDate(day.date)}</p><h2>{day.completedCount}/8 izazova</h2><p>Osnovna zarada {money.format(day.baseEarned)} RSD · ukupno {money.format(day.totalEarned)} RSD</p><small>Slika {day.mysterySolved ? 'pogođena' : 'nije pogođena'} · rešenje je dostupno</small></div>
      <Link className="button button-with-icon" href={`/kviz?date=${day.date}`}>Otvori mapu i sliku</Link>
    </article>)}</div>}
  </main>;
}
