'use client';

import Image from 'next/image';
import { FormEvent, useEffect, useState } from 'react';
import { ImagePlus } from '@untitledui/icons';

type Asset = {
  id: string;
  sha256: string;
  mimeType: string;
  byteSize: number;
  widthPx: number;
  heightPx: number;
  createdAt: string;
  _count: { tiers: number };
};

const dateFormat = new Intl.DateTimeFormat('sr-Latn-RS', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Belgrade',
});

function imageFormat(mimeType: string) {
  return mimeType === 'image/jpeg' ? 'JPG' : mimeType.replace('image/', '').toUpperCase();
}

function imageCountLabel(count: number) {
  return count === 1 ? 'slika' : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14) ? 'slike' : 'slika';
}

export default function CollectionImageLibrary() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    void fetch('/api/admin/assets', { cache: 'no-store' }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error('Biblioteka slika trenutno nije dostupna.');
      if (active) setAssets(Array.isArray(data) ? data : []);
    }).catch((reason: Error) => { if (active) setMessage(reason.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fileInput = form.elements.namedItem('file');
    if (!(fileInput instanceof HTMLInputElement) || !fileInput.files?.[0]) return;

    setUploading(true);
    setMessage('');
    try {
      const response = await fetch('/api/admin/assets', { method: 'POST', body: new FormData(form) });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error === 'INVALID_ASSET' || data.error === 'UNSUPPORTED_OR_INVALID_IMAGE'
          ? 'Izaberi PNG, JPG ili WebP sliku manju od 5 MB.'
          : 'Slika nije mogla da se sačuva. Pokušaj ponovo.');
      }

      form.reset();
      const refreshed = await fetch('/api/admin/assets', { cache: 'no-store' });
      const refreshedAssets = await refreshed.json();
      if (refreshed.ok && Array.isArray(refreshedAssets)) setAssets(refreshedAssets);
      setMessage(response.status === 200 ? 'Ova slika je već u biblioteci.' : 'Slika je dodata u biblioteku kolekcija.');
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Slika nije mogla da se sačuva. Pokušaj ponovo.');
    } finally {
      setUploading(false);
    }
  }

  return <section className="collection-library" id="biblioteka-slika" aria-labelledby="collection-library-title">
    <div className="collection-library-heading">
      <div><p className="eyebrow">ZAJEDNIČKA BIBLIOTEKA</p><h2 id="collection-library-title">Slike predmeta</h2><p>Dodaj i pregledaj slike koje možeš da izabereš u nivoima mesečnih kolekcija.</p></div>
      <span className="admin-count-chip">{assets.length} {imageCountLabel(assets.length)}</span>
    </div>

    <form className="panel collection-upload-form" onSubmit={(event) => void upload(event)}>
      <div className="collection-upload-icon"><ImagePlus className="ui-icon" aria-hidden="true" /></div>
      <div className="collection-upload-copy"><h3>Dodaj sliku</h3><p>PNG, JPG ili WebP · najviše 5 MB</p></div>
      <label className="collection-file-picker">Izaberi fajl<input name="file" type="file" accept="image/png,image/jpeg,image/webp" required /></label>
      <button className="button button-with-icon" type="submit" disabled={uploading}>{uploading ? 'Otpremam…' : 'Otpremi sliku'}</button>
    </form>
    {message && <p className="admin-message collection-library-message" role="status">{message}</p>}

    {loading ? <section className="panel collection-library-state"><p>Učitavam slike…</p></section> : assets.length === 0 ? <section className="panel collection-library-state"><h3>Biblioteka je prazna</h3><p>Dodaj prvu sliku da bi mogla da se koristi kao predmet kolekcije.</p></section> : <div className="collection-asset-grid">
      {assets.map((asset) => <article className="collection-asset-card" key={asset.id}>
        <div className="collection-asset-preview"><Image unoptimized src={`/api/admin/assets/${asset.id}`} alt="Pregled slike kolekcionarskog predmeta" width={480} height={320} /></div>
        <div className="collection-asset-info">
          <div className="collection-asset-title"><strong>{imageFormat(asset.mimeType)}</strong><span>{asset.widthPx} × {asset.heightPx}</span></div>
          <div className="collection-asset-details"><span>{Math.max(1, Math.ceil(asset.byteSize / 1024))} KB</span><span>{asset._count.tiers} {asset._count.tiers === 1 ? 'nivo koristi' : 'nivoa koriste'}</span></div>
          <small>Dodato {dateFormat.format(new Date(asset.createdAt))}</small>
        </div>
      </article>)}
    </div>}
  </section>;
}
