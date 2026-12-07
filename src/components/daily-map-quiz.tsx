'use client';
/* eslint-disable @next/next/no-img-element -- private image tiles need player auth headers; next/image cannot add them. */

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from '@untitledui/icons';
import { ensurePlaySession, guestHeaders } from '@/client/guest-session';
import { gameModeLabel } from '@/domain/game-copy';
import type { MapTerritory } from '@/components/daily-leaflet-map';
import LegacyTodayQuiz from '@/components/today-quiz';

const LeafletMap = dynamic(() => import('@/components/daily-leaflet-map'), { ssr: false, loading: () => <div className="daily-map-loading">Učitavamo mapu…</div> });
const money = new Intl.NumberFormat('sr-Latn-RS');
type Mystery = { rows: number; columns: number; tileCount: number; revealedCount: number; tiles: { index: number; url: string }[]; solved: boolean; canGuess: boolean; nextBonus: number; nextBonusAfterOneMore: number; reward: number; lastGuessCorrect: boolean|null; answer: string|null; explanation: string|null };
type MapPayload = { playDate: string; historical:boolean; map: { version: number; outlineGeoJson: { type:'FeatureCollection'; features: never[] }; attribution: string; territories: MapTerritory[] }; progress: { completedCount: number; totalChallenges: number; baseEarned: number; totalEarned: number; dailyBaseMax: number; territoriesWithReward: number; activeAttemptId: string|null; revision:number }; joker: { usedCount:number; limit:number; multiplier:number }; mystery:Mystery|null; activeAttemptId:string|null; rules:{guessCooldownSeconds:number} };
type Phase = 'loading'|'map'|'legacy'|'unavailable'|'error';

export default function DailyMapQuiz() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>('loading');
  const [data, setData] = useState<MapPayload|null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [selectedId, setSelectedId] = useState<string|null>(null);
  const [useJoker, setUseJoker] = useState(false);
  const [mysteryOpen, setMysteryOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [sendingGuess, setSendingGuess] = useState(false);
  const [answer, setAnswer] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [tileUrls, setTileUrls] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    await ensurePlaySession();
    const query = typeof window === 'undefined' ? '' : window.location.search;
    const requestedDate = new URLSearchParams(query).get('date');
    const response = await fetch(`/api/daily/map${query}`, { headers: guestHeaders(), cache: 'no-store' });
    if (response.status === 404) { setPhase(requestedDate ? 'unavailable' : 'legacy'); return; }
    const payload = await response.json() as MapPayload & { error?: string };
    if (!response.ok) throw new Error(payload.error ?? 'MAP_UNAVAILABLE');
    if (payload.activeAttemptId && !payload.historical) { router.replace(`/kviz/${payload.activeAttemptId}`); return; }
    setData(payload);
    if (payload.mystery?.lastGuessCorrect === false) setMysteryOpen(true);
    setSelectedId((current) => current && payload.map.territories.some((city) => city.id === current && city.status === 'UNPLAYED') ? current : null);
    setPhase('map');
  }, [router]);

  // The request is asynchronous; load hydrates this client-only game after mount.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load().catch((reason) => { setError((reason as Error).message); setPhase('error'); }); }, [load]);
  useEffect(() => {
    const tiles = data?.mystery?.tiles ?? [];
    if (!tiles.length) return;
    const controller = new AbortController();
    let objectUrls: string[] = [];
    void Promise.all(tiles.map(async (tile) => {
      const response = await fetch(tile.url, { headers: guestHeaders(), cache: 'no-store', signal: controller.signal });
      if (!response.ok) return null;
      return { index: tile.index, url: URL.createObjectURL(await response.blob()) };
    })).then((results) => {
      objectUrls = results.flatMap((tile) => tile ? [tile.url] : []);
      if (controller.signal.aborted) { objectUrls.forEach(URL.revokeObjectURL); return; }
      setTileUrls(Object.fromEntries(results.filter((tile): tile is NonNullable<typeof tile> => tile !== null).map((tile) => [tile.index, tile.url])));
    }).catch(() => { if (!controller.signal.aborted) setTileUrls({}); });
    return () => { controller.abort(); objectUrls.forEach(URL.revokeObjectURL); };
  }, [data?.mystery?.tiles]);
  useEffect(() => {
    if (!selectedId) return;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusFrame = window.requestAnimationFrame(() => {
      const closeButton = window.matchMedia('(max-width: 760px)').matches
        ? document.querySelector<HTMLButtonElement>('.daily-city-mobile-layer .daily-panel-close')
        : document.querySelector<HTMLButtonElement>('.apoen-city-popup .daily-panel-close');
      closeButton?.focus();
    });
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setSelectedId(null); };
    window.addEventListener('keydown', closeOnEscape);
    return () => { window.cancelAnimationFrame(focusFrame); window.removeEventListener('keydown', closeOnEscape); previousFocus.current?.focus(); };
  }, [selectedId]);
  const selected = data?.map.territories.find((territory) => territory.id === selectedId) ?? null;
  const selectTerritory = (id: string) => {
    document.querySelector<HTMLDetailsElement>('.daily-map-territories')?.removeAttribute('open');
    setSelectedId(id);
    setUseJoker(false);
    setNotice('');
  };
  const challenge = selected?.challenge ?? null;
  const mapFeatures = useMemo(() => ({ type: 'FeatureCollection' as const, features: data?.map.territories.map((territory) => ({ type: 'Feature' as const, properties: { territoryId: territory.id }, geometry: territory.geometry as never })) ?? [] }), [data?.map.territories]);

  async function startChallenge() {
    if (!challenge || selected?.status !== 'UNPLAYED' || starting || !data) return;
    setStarting(true); setNotice('');
    try {
      await ensurePlaySession();
      const response = await fetch('/api/attempts/start', { method: 'POST', headers: { 'content-type':'application/json', ...guestHeaders() }, body: JSON.stringify({ challengeId: challenge.id, useJoker, requestId: crypto.randomUUID() }) });
      const result = await response.json() as { attemptId?:string; error?:string };
      if (!response.ok) {
        const messages: Record<string,string> = { ACTIVE_ATTEMPT:'Već imaš jedan izazov u toku.', ACTIVE_ATTEMPT_EXPIRED:'Prethodni izazov je istekao. Osveži mapu da vidiš rezultat.', ALREADY_PLAYED:'Ovaj grad je već odigran.', JOKER_UNAVAILABLE:'Dnevni džoker je već potrošen.', DAY_CLOSED:'Dnevni kviz je završen.' };
        throw new Error(messages[result.error ?? ''] ?? 'Izazov trenutno nije moguće pokrenuti.');
      }
      if (result.attemptId) router.push(`/kviz/${result.attemptId}`);
    } catch (reason) { setNotice((reason as Error).message); setStarting(false); }
  }

  async function submitAnswer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data?.mystery || !answer.trim() || sendingGuess) return;
    setSendingGuess(true); setNotice('');
    try {
      const response = await fetch('/api/daily/mystery/guess', { method:'POST', headers:{'content-type':'application/json', ...guestHeaders()}, body:JSON.stringify({ answer, requestId:crypto.randomUUID() }) });
      const result = await response.json() as { correct?:boolean; reward?:number; error?:string };
      if (!response.ok) {
        const messages: Record<string,string> = { GUESS_TOO_EARLY:'Prvo završi jedan izazov pa pokušaj da pogodiš sliku.', GUESS_DURING_ATTEMPT:'Završi aktivni izazov pre pogađanja slike.', ALREADY_SOLVED:'Slika je već pogođena.', DAY_CLOSED:'Dnevni kviz je završen.', GUESS_COOLDOWN:'Sačekaj nekoliko sekundi pre sledećeg pokušaja.' };
        throw new Error(messages[result.error ?? ''] ?? 'Odgovor trenutno nije moguće proveriti.');
      }
      setAnswer('');
      setNotice(result.correct ? `Tačno! Osvojeno ${money.format(result.reward ?? 0)} RSD.` : 'Nije tačno. Pokušaj ponovo kad budeš spreman/spremna.');
      await load();
    } catch (reason) { setNotice((reason as Error).message); }
    finally { setSendingGuess(false); }
  }

  if (phase === 'loading') return <main className="daily-map-page"><section className="panel"><h1>Pripremamo današnju mapu…</h1></section></main>;
  if (phase === 'legacy') return <LegacyTodayQuiz />;
  if (phase === 'unavailable') return <main className="daily-map-page"><section className="panel"><h1>Kviz za ovaj datum nije dostupan</h1><p>Izaberi neki od prethodnih dana iz arhive.</p><Link className="button" href="/kviz/istorija">Otvori arhivu</Link></section></main>;
  if (phase === 'error' || !data) return <main className="daily-map-page"><section className="panel"><h1>Mapa nije mogla da se učita</h1><p role="alert">{error}</p><button className="button" onClick={() => void load()}>Pokušaj ponovo</button></section></main>;

  const mystery = data.mystery;
  const solvedCount = data.progress.completedCount;
  const isComplete = solvedCount === data.progress.totalChallenges;
  const mysteryBonus = mystery?.reward ?? 0;
  const jokerBonus = Math.max(0, data.progress.totalEarned - data.progress.baseEarned - mysteryBonus);
  const cityPanel = selected && <section className="daily-city-panel" role="dialog" aria-label={`Grad ${selected.cityName}`} aria-live="polite"><button className="daily-panel-close" type="button" onClick={() => setSelectedId(null)} aria-label="Zatvori prikaz grada">×</button>
    <div className="daily-city-kicker"><p className="daily-city-status">{selected.status === 'COMPLETED' ? `Završeno · ${money.format(selected.reward ?? 0)} RSD` : selected.status === 'ACTIVE' ? 'U toku' : 'Dostupno'}</p><p className="eyebrow"><span aria-hidden="true">●</span> {selected.cityName.toLocaleUpperCase('sr-Latn')}</p></div>
    {challenge ? <><h2>{challenge.title}</h2><p className="daily-city-area">Oblast: {challenge.category}</p><dl className="daily-city-facts"><div><dt>Format</dt><dd>{gameModeLabel(challenge.mode)}</dd></div><div><dt>Vreme</dt><dd>{challenge.timeLimitSec} sekundi</dd></div><div><dt>Osnovna nagrada do</dt><dd>{money.format(challenge.maxBaseAward)} RSD</dd></div>{useJoker && <div><dt>Sa džokerom do</dt><dd>{money.format(challenge.maxBaseAward*data.joker.multiplier)} RSD</dd></div>}</dl>
      {!data.historical && selected.status === 'UNPLAYED' && data.joker.usedCount<data.joker.limit && <label className="daily-joker-check"><input type="checkbox" checked={useJoker} onChange={(event)=>setUseJoker(event.target.checked)}/><span>Iskoristi dnevni džoker ×{data.joker.multiplier}</span></label>}
      {!data.historical && data.joker.usedCount>=data.joker.limit && <p className="daily-joker-used">Dnevni džoker je iskorišćen.</p>}
      {notice && <p className="daily-map-notice" role="status">{notice}</p>}
      {!data.historical && <button type="button" className="button button-with-icon" onClick={()=>void startChallenge()} disabled={selected.status!=='UNPLAYED'||starting}>{starting?'Pokrećem…':'Započni izazov'}<ArrowRight className="ui-icon" aria-hidden="true"/></button>}
    </> : <><h2>{selected.label}</h2><p>Ovaj grad nema dodeljen izazov u današnjem setu.</p></>}
  </section>;
  return <main className="daily-map-page">
    <section className="daily-map-main" aria-label="Mapa dnevnog kviza">
      <div className="daily-map-stage"><LeafletMap outline={data.map.outlineGeoJson} territories={data.map.territories} selectedId={selectedId} popupContent={cityPanel} onSelect={selectTerritory} />
        {selected && <div className="daily-city-mobile-layer"><button className="daily-city-sheet-backdrop" type="button" onClick={() => setSelectedId(null)} aria-label="Zatvori prikaz grada"/><div className="daily-city-mobile-content">{cityPanel}</div></div>}
        <Link href="/" className="daily-map-back"><ArrowLeft className="ui-icon" aria-hidden="true"/><span>Početna</span></Link>
        <section className="daily-map-hud" aria-label="Napredak dnevnog kviza"><div className="daily-map-hud-count"><span>IZAZOVI</span><strong>{solvedCount}<small> / 8</small></strong></div><div className="daily-map-hud-track" role="progressbar" aria-label="Završeni izazovi" aria-valuemin={0} aria-valuemax={8} aria-valuenow={solvedCount}><span style={{width:`${solvedCount/8*100}%`}}/></div><div className="daily-map-hud-reward"><span>OSVOJENO</span><strong>{money.format(data.progress.totalEarned)} <small>RSD</small></strong></div><div className="daily-map-hud-joker">Džoker <strong>{Math.max(0, data.joker.limit - data.joker.usedCount)}</strong></div></section>
        {isComplete && <section className="daily-map-summary daily-map-completion" aria-live="polite"><p className="eyebrow">DNEVNI REZIME · 8/8</p><div className="daily-summary-stats"><span>Osnovna zarada <strong>{money.format(data.progress.baseEarned)} RSD</strong></span><span>Dodatak džokera <strong>{money.format(jokerBonus)} RSD</strong></span><span>Bonus slike <strong>{money.format(mysteryBonus)} RSD</strong></span><span>Ukupno <strong>{money.format(data.progress.totalEarned)} RSD</strong></span></div></section>}
        {mystery && <section className={`daily-mystery-panel${mysteryOpen ? ' is-open' : ''}`} aria-label="Slika dana"><button type="button" className="daily-mystery-toggle" aria-expanded={mysteryOpen} aria-controls="daily-mystery-content" onClick={() => setMysteryOpen(!mysteryOpen)}>{mysteryOpen ? 'Zatvori sliku' : `Slika dana · ${mystery.revealedCount}/${mystery.tileCount}`} <span aria-hidden="true">{mysteryOpen ? '×' : '↗'}</span></button><div id="daily-mystery-content" className="daily-mystery-content"><header><div><p className="eyebrow">{data.historical ? 'SLIKA IZ ARHIVE' : 'MISTERIOZNA SLIKA'}</p><h2 id="daily-mystery-title">{data.historical ? 'Rešenje slike dana' : 'Pogodi sliku dana'}</h2></div>{!data.historical && <span>{mystery.revealedCount}/{mystery.tileCount}</span>}</header>
          <div className="daily-mystery-grid" role="img" aria-label={`${mystery.revealedCount} od ${mystery.tileCount} delova slike otkriveno`} style={{gridTemplateColumns:`repeat(${mystery.columns}, minmax(0,1fr))`}}>{Array.from({length:mystery.tileCount},(_,index)=>{const url=tileUrls[index];return url?<img key={index} src={url} alt="" aria-hidden="true" loading="lazy"/>:<span key={index} aria-hidden="true"/>})}</div>
          {mystery.solved || mystery.answer !== null ? <div className="daily-mystery-result"><strong>{mystery.solved ? 'Slika je pogođena' : 'Rešenje slike'}: {mystery.answer}</strong>{mystery.explanation && <p>{mystery.explanation}</p>}</div> : data.historical ? <p className="daily-mystery-hint">Slika nije bila pogođena tokom igre. Rešenje se prikazuje nakon završetka dana.</p> : <><p className="daily-mystery-bonus">Bonus za tačan odgovor sada: <strong>{money.format(mystery.nextBonus)} RSD</strong>{solvedCount<8&&<small>Posle sledećeg izazova: {money.format(mystery.nextBonusAfterOneMore)} RSD</small>}</p>
            {mystery.canGuess && !data.historical && <form className="daily-mystery-guess" onSubmit={(event)=>void submitAnswer(event)}><label htmlFor="daily-mystery-answer">Tvoj odgovor</label><div><input id="daily-mystery-answer" value={answer} onChange={(event)=>setAnswer(event.target.value)} maxLength={160} autoComplete="off"/><button className="button secondary" disabled={sendingGuess||!answer.trim()}>{sendingGuess?'Proveravam…':'Pogodi'}</button></div></form>}
            {mystery.lastGuessCorrect===false && <p className="daily-mystery-feedback" role="status">Odgovor nije tačan. Možeš da pokušaš ponovo.</p>}
            {!mystery.canGuess && !isComplete && <p className="daily-mystery-hint">Završi prvi izazov pa pokušaj. Pogodak je dostupan dok traje današnji kviz.</p>}
            {notice && <p className="daily-map-notice" role="status">{notice}</p>}
          </>}
          </div>
        </section>}
        <details className="daily-map-territories"><summary>Teritorije <span>{data.map.territories.length}</span></summary><div className="daily-map-territories-content"><div className="daily-map-legend" aria-label="Legenda mape"><span><i className="legend-empty"/> Neodigrano</span><span><i className="legend-active"/> U toku</span><span><i className="legend-zero"/> Završeno, bez nagrade</span><span><i className="legend-low"/> 1–39%</span><span><i className="legend-mid"/> 40–79%</span><span><i className="legend-high"/> 80–100% · ★</span></div><div className="daily-city-list" aria-label="Izaberi grad">
          {data.map.territories.map((territory) => <button key={territory.id} type="button" className={`daily-city-option${territory.id===selectedId?' selected':''}`} onClick={() => selectTerritory(territory.id)} aria-pressed={territory.id===selectedId}>
            <span className="daily-city-dot" style={{backgroundColor:territory.color}}/><span className="daily-city-name">{territory.cityName}<small>{territory.areaLabel}</small></span>
            <span className="daily-city-result">{territory.status==='UNPLAYED'?'Dostupno':territory.status==='ACTIVE'?'U toku':`${money.format(territory.reward ?? 0)} RSD${territory.basisPoints===10000?' · ★':''}`}</span>
          </button>)}
        </div><p className="daily-map-disclaimer">Teritorije su izmišljene i ne predstavljaju administrativne granice.</p></div></details>
      </div>
    </section>
  </main>;
}
