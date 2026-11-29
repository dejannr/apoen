'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, Plus } from '@untitledui/icons';
import CollectionImageLibrary from '@/components/admin/collection-image-library';

type Tier = {
  tierNo: number;
  thresholdAmount: number;
  tierName: string;
  description: string;
  assetId: string;
  assetAlt: string;
  asset: { id: string; mimeType: string; widthPx: number; heightPx: number };
};
type Season = { id: string; year: number; month: number; status: string; collectibleTheme: string; tiers: Tier[]; _count: { sets: number } };
const money = new Intl.NumberFormat('sr-Latn-RS');
const monthName = new Intl.DateTimeFormat('sr-Latn-RS', { month: 'long', timeZone: 'UTC' });
const statusLabel: Record<string, string> = { DRAFT: 'U pripremi', PUBLISHED: 'Objavljena', CLOSED: 'Zatvorena' };

function isComplete(season: Season) {
  const tiers = [...season.tiers].sort((a, b) => a.tierNo - b.tierNo);
  const maxAmount = 50_000 * new Date(Date.UTC(season.year, season.month, 0)).getUTCDate();
  return Boolean(season.collectibleTheme.trim() && tiers.length && tiers[0].thresholdAmount === 0
    && tiers.every((tier, index) => tier.tierNo === index + 1 && tier.thresholdAmount <= maxAmount && tier.tierName.trim() && tier.assetId && tier.assetAlt.trim()
      && (index === 0 || tier.thresholdAmount > tiers[index - 1].thresholdAmount)));
}

export default function AdminSeasonList() {
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void fetch('/api/admin/seasons', { cache: 'no-store' }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error('Mesečne kolekcije trenutno nisu dostupne.');
      if (active) setSeasons(Array.isArray(data) ? data : []);
    }).catch((reason: Error) => { if (active) setError(reason.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return <main className="admin-content">
    <p className="eyebrow">SADRŽAJ · KOLEKCIJE</p>
    <div className="admin-list-heading"><div><h1>Kolekcije</h1><p>Na jednom mestu upravljaj mesečnim nagradama i slikama predmeta.</p></div><Link className="button button-with-icon" href="/admin/seasons/new"><Plus className="ui-icon" aria-hidden="true" />Nova kolekcija</Link></div>
    <section className="panel admin-table-panel collection-season-panel" aria-labelledby="collection-season-title">
      <div className="collection-section-heading"><div><h2 id="collection-season-title">Mesečne kolekcije</h2><p>Teme, nivoi nagrada i status pripreme za svaki mesec.</p></div><span className="admin-count-chip">{seasons.length} {seasons.length === 1 ? 'mesec' : 'meseci'}</span></div>
      <div className="admin-table-tools"><span>Nacrt možeš dopunjavati do objave.</span></div>
      {loading ? <p>Učitavam mesečne kolekcije…</p> : error ? <p role="alert">{error}</p> : seasons.length === 0 ? <div className="admin-empty"><h2>Još nema kolekcija</h2><p>Napravi mesečnu kolekciju, pa dodaj nivoe i njihove slike.</p><Link className="button button-with-icon" href="/admin/seasons/new"><Plus className="ui-icon" aria-hidden="true" />Napravi prvu kolekciju</Link></div> : <div className="collection-season-list">
        {seasons.map((season) => {
          const complete = isComplete(season);
          const month = `${monthName.format(new Date(Date.UTC(season.year, season.month - 1, 1)))} ${season.year}`;
          return <article className="collection-season-card" key={season.id}>
            <div className="collection-season-card-heading">
              <div className="collection-season-title"><span>{month}</span><h3>{season.collectibleTheme || 'Kolekcija bez teme'}</h3></div>
              <div className="collection-season-badges"><span className={`admin-status admin-status-${season.status.toLowerCase()}`}>{statusLabel[season.status] ?? season.status}</span><span className={`completion ${complete ? 'complete' : 'incomplete'}`}>{complete ? 'Potpuna' : 'Nepotpuna'}</span></div>
            </div>
            <div className="collection-season-overview"><span>{season.tiers.length} {season.tiers.length === 1 ? 'nivo' : 'nivoa'}</span><span>{season._count.sets} dnevnih kvizova</span></div>
            <div className="collection-tier-summary">
              <h4>Nivoi i pragovi</h4>
              {season.tiers.length === 0 ? <p className="collection-tier-empty">Nivoi još nisu dodati.</p> : <ol className="collection-tier-list">
                {season.tiers.map((tier) => <li className="collection-tier-row" key={tier.tierNo}>
                  <span className="collection-tier-index">{String(tier.tierNo).padStart(2, '0')}</span>
                  <div className="collection-tier-thumb">{tier.assetId ? <Image unoptimized src={`/api/admin/assets/${tier.asset.id}`} alt={tier.assetAlt || `Slika predmeta ${tier.tierName || tier.tierNo}`} width={80} height={80} /> : <span>Bez slike</span>}</div>
                  <div className="collection-tier-name"><strong>{tier.tierName || 'Predmet bez naziva'}</strong><small>{tier.assetId ? `${tier.asset.widthPx} × ${tier.asset.heightPx} · ${tier.asset.mimeType.replace('image/', '').toUpperCase()}` : 'Slika nije izabrana'}</small></div>
                  <div className="collection-tier-threshold"><small>Prag ukupne zarade</small><strong>{money.format(tier.thresholdAmount)} RSD</strong></div>
                </li>)}
              </ol>}
            </div>
            <div className="collection-season-card-footer"><span>{complete ? 'Svi nivoi imaju prag i sliku.' : 'Dopuni pragove, nazive ili slike da završiš kolekciju.'}</span><Link className="button secondary button-with-icon" href={`/admin/seasons/${season.id}`}>{season.status === 'DRAFT' ? 'Uredi kolekciju' : 'Pregledaj kolekciju'}<ArrowRight className="ui-icon" aria-hidden="true" /></Link></div>
          </article>;
        })}
      </div>}
    </section>
    <CollectionImageLibrary />
    <p className="admin-footnote">Objavljene i zatvorene kolekcije su zaključane da sačuvaju nagrade i predmete koji su već dodeljeni igračima.</p>
  </main>;
}
