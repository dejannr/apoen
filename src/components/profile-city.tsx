'use client';

import { FormEvent, useState } from 'react';
import CityField from '@/components/city-field';

export default function ProfileCity({ city: initialCity }: { city: string | null }) {
  const [city, setCity] = useState(initialCity);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const choice = String(form.get('cityChoice') ?? '');
    const value = choice === '__other__' ? String(form.get('otherCity') ?? '') : choice;
    setSaving(true);
    try {
      const response = await fetch('/api/profile/city', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ city: value }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Grad nije mogao da se sačuva.');
      setCity(result.city); setMessage('Grad je sačuvan. Sada možeš da vidiš gradsku rang-listu.');
    } catch (error) { setMessage((error as Error).message); }
    finally { setSaving(false); }
  }

  return <section className="panel profile-city-section">
    <header className="profile-section-heading">
      <div><p className="eyebrow">PODEŠAVANJA</p><h2>Gradska rang-lista</h2></div>
      {city && <span className="profile-count">Podešeno</span>}
    </header>
    {city ? <div className="profile-city-value"><span>Tvoj grad</span><strong>{city}</strong></div> : <><p>Izaberi grad ili opštinu da bi se pojavio/la na gradskoj rang-listi.</p><form className="profile-city-form" onSubmit={submit}><CityField/><button className="button" disabled={saving}>{saving ? 'Čuvam…' : 'Sačuvaj grad'}</button></form></>}
    {message&&<p className="profile-city-message" role="status">{message}</p>}
  </section>;
}
