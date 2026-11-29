'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Plus, Save01, Send01, Trash01 } from '@untitledui/icons';

type Asset = { id: string; mimeType: string; byteSize: number; widthPx: number; heightPx: number; _count?: { tiers: number } };
type Tier = { tierNo: number; thresholdAmount: number; tierName: string; description: string; assetId: string; assetAlt: string };
type Season = { id: string; year: number; month: number; status: string; collectibleTheme: string; tiers: (Tier & { asset: Asset })[]; _count: { sets: number } };
const money = new Intl.NumberFormat('sr-Latn-RS');
const monthNames = new Intl.DateTimeFormat('sr-Latn-RS', { month: 'long', timeZone: 'UTC' });
const statusLabels: Record<string, string> = { DRAFT: 'U pripremi', PUBLISHED: 'Objavljena', CLOSED: 'Zatvorena' };

function blankTier(tierNo: number, thresholdAmount: number): Tier {
  return { tierNo, thresholdAmount, tierName: '', description: '', assetId: '', assetAlt: '' };
}

function isComplete(theme: string, tiers: Tier[], maxAmount: number) {
  return Boolean(theme.trim() && tiers.length > 0 && tiers[0].thresholdAmount === 0
    && tiers.every((tier, index) => tier.tierNo === index + 1 && tier.thresholdAmount <= maxAmount
      && tier.tierName.trim() && tier.assetId && tier.assetAlt.trim()
      && (index === 0 || tier.thresholdAmount > tiers[index - 1].thresholdAmount)));
}

export default function AdminSeasonEditor({ seasonId }: { seasonId: string }) {
  const [season, setSeason] = useState<Season | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [theme, setTheme] = useState('');
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploadingTier, setUploadingTier] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetch(`/api/admin/seasons/${seasonId}`, { cache: 'no-store' }).then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error === 'NOT_FOUND' ? 'Mesečna kolekcija nije pronađena.' : 'Kolekcija nije mogla da se učita.');
        return data as Season;
      }),
      fetch('/api/admin/assets', { cache: 'no-store' }).then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error('Biblioteka slika nije dostupna.');
        return Array.isArray(data) ? data as Asset[] : [];
      }),
    ]).then(([loadedSeason, loadedAssets]) => {
      if (!active) return;
      setSeason(loadedSeason);
      setTheme(loadedSeason.collectibleTheme);
      setTiers(loadedSeason.tiers.map(({ asset: _asset, ...tier }) => tier));
      const allAssets = [...loadedAssets];
      for (const tier of loadedSeason.tiers) if (!allAssets.some((asset) => asset.id === tier.asset.id)) allAssets.push(tier.asset);
      setAssets(allAssets);
    }).catch((reason: Error) => { if (active) setError(reason.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [seasonId]);

  const editable = season?.status === 'DRAFT';
  const maxAmount = useMemo(() => season ? 50_000 * new Date(Date.UTC(season.year, season.month, 0)).getUTCDate() : 0, [season]);
  const complete = isComplete(theme, tiers, maxAmount);
  const selectedAssetIds = useMemo(() => new Set(tiers.map((tier) => tier.assetId).filter(Boolean)), [tiers]);

  function updateTier(index: number, field: keyof Tier, value: string | number) {
    setDirty(true);
    setTiers((current) => current.map((tier, tierIndex) => tierIndex === index ? { ...tier, [field]: value } : tier));
  }

  function addTier() {
    const last = tiers.at(-1);
    const nextThreshold = last ? Math.min(maxAmount, last.thresholdAmount + 5_000) : 0;
    setTiers((current) => [...current, blankTier(current.length + 1, nextThreshold)]);
    setDirty(true);
  }

  function removeTier(index: number) {
    setTiers((current) => current.filter((_, tierIndex) => tierIndex !== index).map((tier, tierIndex) => ({ ...tier, tierNo: tierIndex + 1 })));
    setDirty(true);
  }

  async function uploadAsset(file: File | undefined, index: number) {
    if (!file) return;
    setUploadingTier(index);
    setMessage('');
    try {
      const form = new FormData();
      form.set('file', file);
      const response = await fetch('/api/admin/assets', { method: 'POST', body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error === 'INVALID_ASSET' ? 'Slika mora biti PNG, JPG ili WebP i ne sme biti veća od 5 MB.' : 'Slika nije mogla da se otpremi.');
      const asset = result as Asset;
      setAssets((current) => [asset, ...current.filter((item) => item.id !== asset.id)]);
      setTiers((current) => current.map((tier, tierIndex) => tierIndex === index ? { ...tier, assetId: asset.id } : tier));
      setDirty(true);
      setMessage('Slika je otpremljena i izabrana za ovaj nivo. Sačuvaj izmene kolekcije.');
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Slika nije mogla da se otpremi.');
    } finally { setUploadingTier(null); }
  }

  async function save() {
    if (!season || !editable) return;
    if (tiers.some((tier) => !tier.tierName.trim() || !tier.assetId || !tier.assetAlt.trim())) {
      setMessage('Dopuni naziv i opis slike za svaki nivo koji si dodao, ili ukloni nedovršeni nivo.');
      return;
    }
    if (tiers.length && (tiers[0].thresholdAmount !== 0 || tiers.some((tier, index) => index > 0 && tier.thresholdAmount <= tiers[index - 1].thresholdAmount))) {
      setMessage('Prvi nivo mora imati prag 0 RSD, a svaki sledeći veći prag od prethodnog.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(`/api/admin/seasons/${season.id}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ theme, tiers }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error === 'NOT_EDITABLE' ? 'Kolekcija je već objavljena i zaključana.' : result.error === 'INVALID_TIERS' ? 'Nivoi ili pragovi zarade nisu ispravni.' : result.error === 'TIER_CONFLICT' ? 'Proveri izabrane slike i podatke nivoa.' : 'Izmene nisu sačuvane.');
      setSeason((current) => current ? { ...current, collectibleTheme: result.collectibleTheme, tiers: result.tiers.map((tier: Tier) => ({ ...tier, asset: assets.find((asset) => asset.id === tier.assetId) ?? { id: tier.assetId, mimeType: '', byteSize: 0, widthPx: 0, heightPx: 0 } })) } : current);
      setDirty(false);
      setMessage('Izmene kolekcije su sačuvane.');
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Izmene nisu sačuvane.');
    } finally { setBusy(false); }
  }

  async function publish() {
    if (!season || !editable || dirty || !complete) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(`/api/admin/seasons/${season.id}/publish`, { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(Array.isArray(result.details) ? result.details.join(' ') : 'Kolekcija nije mogla da se objavi.');
      setSeason((current) => current ? { ...current, status: result.status } : current);
      setMessage('Mesečna kolekcija je objavljena i sada je zaključana.');
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Kolekcija nije mogla da se objavi.');
    } finally { setBusy(false); }
  }

  if (loading) return <main className="admin-content"><p>Učitavam mesečnu kolekciju…</p></main>;
  if (error || !season) return <main className="admin-content"><Link className="icon-link" href="/admin/seasons"><ArrowLeft className="ui-icon" aria-hidden="true" />Sve kolekcije</Link><section className="panel"><h1>Kolekcija nije dostupna</h1><p role="alert">{error || 'Mesečna kolekcija nije pronađena.'}</p></section></main>;

  const month = `${monthNames.format(new Date(Date.UTC(season.year, season.month - 1, 1)))} ${season.year}`;
  return <main className="admin-content">
    <Link className="icon-link" href="/admin/seasons"><ArrowLeft className="ui-icon" aria-hidden="true" />Sve kolekcije</Link>
    <p className="eyebrow">MESEČNA KOLEKCIJA · {month.toLocaleUpperCase('sr-Latn-RS')}</p>
    <div className="editor-title season-editor-title"><div><h1>{theme || season.collectibleTheme}</h1><p>Uredi temu, pragove i predmete koje igrači osvajaju tokom meseca.</p></div><span className={`admin-status admin-status-${season.status.toLowerCase()}`}>{statusLabels[season.status] ?? season.status}</span></div>
    {season.status !== 'DRAFT' && <p className="admin-message">Ova kolekcija je zaključana. Objavljeni podaci ostaju nepromenjeni zbog predmeta koji mogu biti dodeljeni igračima.</p>}

    <section className="panel season-meta-panel">
      <div><span>Period</span><strong>{month}</strong></div><div><span>Dnevni kvizovi</span><strong>{season._count.sets}</strong></div><div><span>Najveća moguća zarada</span><strong>{money.format(maxAmount)} RSD</strong></div>
    </section>

    <div className="season-section-heading"><div><h2>Postavke kolekcije</h2><p>Tema se prikazuje igračima u kolekciji za ovaj mesec.</p></div></div>
    <section className="panel season-form">
      <label>Tema kolekcije<input value={theme} maxLength={120} onChange={(event) => { setTheme(event.target.value); setDirty(true); }} disabled={!editable} /></label>
    </section>

    <div className="season-section-heading"><div><h2>Nivoi i predmeti</h2><p>Svaki nivo ima prag ukupne zarade i predmet sa slikom. Nulti prag je obavezan pre objave.</p></div>{editable && <button className="button secondary button-with-icon" type="button" onClick={addTier}><Plus className="ui-icon" aria-hidden="true" />Dodaj nivo</button>}</div>
    {tiers.length === 0 ? <section className="panel admin-empty season-no-tiers"><h3>Kolekcija još nema nivoe</h3><p>Možeš prvo sačuvati temu, a nivoe dodati kada pripremiš njihove pragove i slike.</p>{editable && <button className="button button-with-icon" type="button" onClick={addTier}><Plus className="ui-icon" aria-hidden="true" />Dodaj prvi nivo</button>}</section> : <div className="season-tier-list">
      {tiers.map((tier, index) => {
        const asset = assets.find((item) => item.id === tier.assetId);
        return <fieldset className="panel season-tier" key={`${season.id}-${index}`} disabled={!editable || uploadingTier !== null}><legend className="admin-sr-only">Nivo {index + 1}</legend>
          <div className="season-tier-heading"><span className="season-tier-number">{String(index + 1).padStart(2, '0')}</span><div><h3>Nivo {index + 1}</h3><p>{index === 0 ? 'Početni prag' : `Prethodni prag: ${money.format(tiers[index - 1].thresholdAmount)} RSD`}</p></div>{editable && <button className="icon-button-danger" type="button" aria-label={`Ukloni nivo ${index + 1}`} onClick={() => removeTier(index)}><Trash01 className="ui-icon" aria-hidden="true" /></button>}</div>
          <div className="season-tier-fields">
            <label>Predmet<input value={tier.tierName} maxLength={120} placeholder="Na primer: Bronza" onChange={(event) => updateTier(index, 'tierName', event.target.value)} /></label>
            <label>Prag ukupne zarade (RSD)<input type="number" min="0" max={maxAmount} step="1" value={tier.thresholdAmount} onChange={(event) => updateTier(index, 'thresholdAmount', Number(event.target.value))} /></label>
            <label className="season-tier-description">Opis predmeta<textarea value={tier.description} maxLength={1000} rows={2} placeholder="Kratak opis koji će igrači videti u kolekciji." onChange={(event) => updateTier(index, 'description', event.target.value)} /></label>
            <label>Slika predmeta<select value={tier.assetId} onChange={(event) => updateTier(index, 'assetId', event.target.value)}><option value="">Izaberi sliku iz biblioteke</option>{assets.map((item) => <option key={item.id} value={item.id}>{item.widthPx}×{item.heightPx} · {Math.ceil(item.byteSize / 1024)} KB{selectedAssetIds.has(item.id) && item.id !== tier.assetId ? ' · već se koristi' : ''}</option>)}</select></label>
            <label>Otpremi sliku za ovaj nivo<input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploadingTier !== null} onChange={(event) => { void uploadAsset(event.currentTarget.files?.[0], index); event.currentTarget.value = ''; }} /><small>{uploadingTier === index ? 'Otprema se slika…' : 'PNG, JPG ili WebP · najviše 5 MB'}</small></label>
            <label>Opis slike za čitače ekrana<input value={tier.assetAlt} maxLength={250} placeholder="Opiši šta je na slici" onChange={(event) => updateTier(index, 'assetAlt', event.target.value)} /></label>
            {asset && <div className="season-tier-preview"><Image unoptimized src={`/api/admin/assets/${asset.id}`} alt={tier.assetAlt || 'Pregled slike predmeta'} width={160} height={120} /><small>{asset.mimeType} · {asset.widthPx}×{asset.heightPx}</small></div>}
          </div>
        </fieldset>;
      })}
    </div>}

    <section className="panel season-publish-panel">
      <div><h2>Objava kolekcije</h2><p>{complete ? 'Svi nivoi imaju redosled, prag i sliku.' : 'Kolekcija je nepotpuna. Proveri nulti prag, redosled nivoa, nazive i slike.'}</p></div>
      <div className="season-form-actions">{editable && <button className="button button-with-icon" type="button" disabled={busy || uploadingTier !== null || !dirty} onClick={() => void save()}><Save01 className="ui-icon" aria-hidden="true" />{busy ? 'Čuvam…' : 'Sačuvaj izmene'}</button>}{editable && <button className="button secondary button-with-icon" type="button" disabled={busy || uploadingTier !== null || dirty || !complete} onClick={() => void publish()}><Send01 className="ui-icon" aria-hidden="true" />{busy ? 'Objavljujem…' : 'Objavi kolekciju'}</button>}</div>
      {dirty && editable && <p className="season-unsaved">Imaš nesačuvane izmene. Sačuvaj ih pre objave.</p>}
      {message && <p className="admin-message" role="status">{message}</p>}
    </section>
  </main>;
}
