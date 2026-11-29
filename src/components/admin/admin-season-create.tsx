'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { ArrowLeft, ArrowRight } from '@untitledui/icons';
import { useRouter } from 'next/navigation';

export default function AdminSeasonCreate() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/admin/seasons', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ year: Number(form.get('year')), month: Number(form.get('month')), theme: String(form.get('theme') ?? ''), tiers: [] }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error === 'SEASON_OR_ASSET_CONFLICT' ? 'Kolekcija za taj mesec već postoji ili podaci nisu sačuvani.' : 'Kolekcija nije mogla da se napravi. Proveri unete podatke.');
      router.push(`/admin/seasons/${result.id}`);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Kolekcija nije mogla da se napravi.');
      setBusy(false);
    }
  }

  return <main className="admin-content">
    <Link className="icon-link" href="/admin/seasons"><ArrowLeft className="ui-icon" aria-hidden="true" />Sve kolekcije</Link>
    <p className="eyebrow">NOVA MESEČNA KOLEKCIJA</p>
    <h1>Napravi kolekciju</h1>
    <p className="admin-intro">Prvo odaberi mesec i temu. Nivoe, pragove zarade i slike možeš da dodaš i sačuvaš u sledećem koraku.</p>
    <form className="panel season-form" onSubmit={(event) => void submit(event)}>
      <div className="season-create-grid">
        <label>Godina<input name="year" type="number" min="2020" max="2200" placeholder="2027" required /></label>
        <label>Mesec<input name="month" type="number" min="1" max="12" placeholder="1–12" required /></label>
      </div>
      <label>Tema kolekcije<input name="theme" maxLength={120} placeholder="Na primer: Svemir" required /></label>
      {message && <p className="admin-message" role="alert">{message}</p>}
      <div className="season-form-actions"><Link className="button secondary" href="/admin/seasons">Otkaži</Link><button className="button button-with-icon" disabled={busy}>{busy ? 'Pravim…' : 'Nastavi na nivoe'}{!busy && <ArrowRight className="ui-icon" aria-hidden="true" />}</button></div>
    </form>
  </main>;
}
