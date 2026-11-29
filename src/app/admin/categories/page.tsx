'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Plus, Power01 } from '@untitledui/icons';

type Category = { id: string; slug: string; name: string; isActive: boolean };

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');

  async function refresh() {
    const response = await fetch('/api/admin/categories', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error('Oblasti trenutno nisu dostupne.');
    setCategories(Array.isArray(data) ? data : []);
  }

  useEffect(() => {
    let active = true;
    void fetch('/api/admin/categories', { cache: 'no-store' }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error('Oblasti trenutno nisu dostupne.');
      if (active) setCategories(Array.isArray(data) ? data : []);
    }).catch((reason: Error) => { if (active) setMessage(reason.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setMessage('');
    const response = await fetch('/api/admin/categories', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug: values.get('slug'), name: values.get('name') }),
    });
    const result = await response.json();
    if (!response.ok) { setMessage(result.error === 'SLUG_EXISTS' ? 'Taj identifikator je već zauzet.' : 'Oblast nije dodata. Proveri naziv i identifikator.'); return; }
    form.reset();
    setMessage(`Oblast „${result.name}” je dodata.`);
    await refresh();
  }

  async function toggle(category: Category) {
    setBusyId(category.id);
    setMessage('');
    try {
      const response = await fetch(`/api/admin/categories/${category.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ isActive: !category.isActive }),
      });
      if (!response.ok) throw new Error('Status oblasti nije promenjen.');
      const updated = await response.json() as Category;
      setCategories((rows) => rows.map((row) => row.id === updated.id ? updated : row));
      setMessage(`Oblast „${updated.name}” je ${updated.isActive ? 'aktivirana' : 'deaktivirana'}.`);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Status oblasti nije promenjen.');
    } finally { setBusyId(''); }
  }

  return <main className="admin-content">
    <p className="eyebrow">SADRŽAJ · PITANJA</p>
    <div className="admin-list-heading"><div><h1>Oblasti</h1><p>Grupiši pitanja u oblasti koje igrači mogu lako da prepoznaju.</p></div><span className="admin-count-chip">{categories.length} oblasti</span></div>
    <form className="panel category-create-form" onSubmit={(event) => void create(event)}>
      <div><h2>Dodaj oblast</h2><p>Oblast mora da ima naziv za igrače i jedinstveni identifikator za sistem.</p></div>
      <div className="category-form-fields"><label>Naziv oblasti<input name="name" placeholder="Na primer: Priroda" maxLength={80} required /></label><label>Identifikator<input name="slug" placeholder="priroda" pattern="[a-z0-9-]{2,48}" maxLength={48} required /><small>Mala latinična slova, brojevi i crtice.</small></label><button className="button button-with-icon" type="submit"><Plus className="ui-icon" aria-hidden="true" />Dodaj oblast</button></div>
    </form>
    {message && <p className="admin-message" role="status">{message}</p>}
    <section className="panel admin-table-panel category-list-panel">
      <div className="category-list-heading"><div><h2>Sve oblasti</h2><p>Isključene oblasti se ne nude pri izradi novih pitanja.</p></div></div>
      {loading ? <p>Učitavam oblasti…</p> : categories.length === 0 ? <div className="admin-empty"><h3>Nema dodatih oblasti</h3><p>Dodaj prvu oblast da bi pitanja mogla da se razvrstaju.</p></div> : <div className="admin-table-scroll"><table className="admin-quiz-table admin-category-table">
        <thead><tr><th>Oblast</th><th>Identifikator</th><th>Status</th><th>Akcija</th></tr></thead>
        <tbody>{categories.map((category) => <tr key={category.id}>
          <td data-label="Oblast"><strong>{category.name}</strong></td>
          <td data-label="Identifikator"><code className="category-slug">{category.slug}</code></td>
          <td data-label="Status"><span className={`admin-pill ${category.isActive ? 'admin-pill-active' : 'admin-pill-disabled'}`}><i aria-hidden="true" />{category.isActive ? 'Aktivna' : 'Isključena'}</span></td>
          <td data-label="Akcija" className="category-action-cell"><button className={`admin-action-button ${category.isActive ? 'warning' : 'success'}`} type="button" disabled={busyId === category.id} onClick={() => void toggle(category)}><Power01 className="ui-icon" aria-hidden="true" />{busyId === category.id ? 'Čuvam…' : category.isActive ? 'Deaktiviraj' : 'Aktiviraj'}</button></td>
        </tr>)}</tbody>
      </table></div>}
    </section>
  </main>;
}
