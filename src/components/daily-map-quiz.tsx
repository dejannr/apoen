'use client';
/* eslint-disable @next/next/no-img-element -- private image tiles need player auth headers; next/image cannot add them. */

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Atom01, BarChart07, Car01, CheckCircle, ClockRewind, Film01, Globe01, HelpCircle, Lightbulb01, List, MusicNote01, Target01, Trophy01 } from '@untitledui/icons';
import BrandLogo from '@/components/brand-logo';
import { ensurePlaySession, guestHeaders } from '@/client/guest-session';
import type { MapTerritory } from '@/components/daily-leaflet-map';
import LegacyTodayQuiz from '@/components/today-quiz';
import QuizAttempt from '@/components/quiz-attempt';
import DenominationImage from '@/components/denomination-image';

function MapLoading({ label }: { label: string }) {
  return <div className="daily-map-loading" role="status" aria-live="polite">
    <span className="daily-map-loading-pin" aria-hidden="true" />
    <span className="daily-map-loading-label">{label}</span>
    <span className="daily-map-loading-track" aria-hidden="true"><span /></span>
  </div>;
}

const LeafletMap = dynamic(() => import('@/components/daily-leaflet-map'), { ssr: false, loading: () => <MapLoading label="Učitavamo mapu" /> });
const money = new Intl.NumberFormat('sr-Latn-RS');
const MAX_CHALLENGE_TIME_SEC = 180;
function categoryIcon(category: string) {
  const slug = category.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (slug.includes('geograf') || slug.includes('map')) return Globe01;
  if (slug.includes('sport')) return Trophy01;
  if (slug.includes('istor')) return ClockRewind;
  if (slug.includes('film') || slug.includes('serij')) return Film01;
  if (slug.includes('muzik')) return MusicNote01;
  if (slug.includes('nauk')) return Atom01;
  if (slug.includes('automobil') || slug.includes('auto')) return Car01;
  if (slug.includes('opste-znanje') || slug.includes('opste')) return Lightbulb01;
  return HelpCircle;
}
function CategoryIcon({ category }: { category: string }) {
  const Icon = categoryIcon(category);
  return <Icon className="daily-challenge-category-icon" aria-hidden="true" />;
}
function ChallengeIcon({ mode }: { mode: string }) {
  const Icon = mode === 'EDGE' ? Target01 : mode === 'CONFIDENCE' ? CheckCircle : mode === 'ORDER' ? List : mode === 'HIGH_LOW' ? BarChart07 : HelpCircle;
  return <Icon className="daily-challenge-visual-icon" aria-hidden="true" />;
}
type Mystery = { rows: number; columns: number; tileCount: number; revealedCount: number; tiles: { index: number; url: string }[]; solved: boolean; canGuess: boolean; nextBonus: number; nextBonusAfterOneMore: number; reward: number; lastGuessCorrect: boolean|null; answer: string|null; explanation: string|null };
type MapPayload = { playDate: string; historical:boolean; map: { version: number; outlineGeoJson: { type:'FeatureCollection'; features: never[] }; attribution: string; territories: MapTerritory[] }; progress: { completedCount: number; totalChallenges: number; baseEarned: number; totalEarned: number; dailyBaseMax: number; territoriesWithReward: number; activeAttemptId: string|null; revision:number }; joker: { usedCount:number; limit:number; multiplier:number }; mystery:Mystery|null; activeAttemptId:string|null; rules:{guessCooldownSeconds:number} };
type Phase = 'loading'|'map'|'legacy'|'unavailable'|'error';
type PanelStep = 'launch' | 'question' | 'image';

export default function DailyMapQuiz() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [data, setData] = useState<MapPayload|null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const rewardsDialogRef = useRef<HTMLDialogElement | null>(null);
  const [rewardsOpen, setRewardsOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string|null>(null);
  const [activeAttemptId, setActiveAttemptId] = useState<string|null>(null);
  const [panelStep, setPanelStep] = useState<PanelStep>('launch');
  const [useJoker, setUseJoker] = useState(false);
  const [mysteryOpen, setMysteryOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [sendingGuess, setSendingGuess] = useState(false);
  const [answer, setAnswer] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [tileUrls, setTileUrls] = useState<Record<number, string>>({});

  useEffect(() => {
    const dialog = rewardsDialogRef.current;
    if (!dialog) return;
    if (rewardsOpen && !dialog.open) dialog.showModal();
    else if (!rewardsOpen && dialog.open) dialog.close();
  }, [rewardsOpen]);

  const load = useCallback(async () => {
    await ensurePlaySession();
    const query = typeof window === 'undefined' ? '' : window.location.search;
    const requestedDate = new URLSearchParams(query).get('date');
    const response = await fetch(`/api/daily/map${query}`, { headers: guestHeaders(), cache: 'no-store' });
    if (response.status === 404) { setPhase(requestedDate ? 'unavailable' : 'legacy'); return; }
    const payload = await response.json() as MapPayload & { error?: string };
    if (!response.ok) throw new Error(payload.error ?? 'MAP_UNAVAILABLE');
    setData(payload);
    if (payload.mystery?.lastGuessCorrect === false) setMysteryOpen(true);
    const activeTerritory = payload.historical ? undefined : payload.map.territories.find((city) => city.attemptId === payload.activeAttemptId || city.status === 'ACTIVE');
    setActiveAttemptId(activeTerritory ? payload.activeAttemptId : null);
    if (activeTerritory) setPanelStep('question');
    else if (payload.historical && payload.mystery) { setPanelStep('image'); setMysteryOpen(true); }
    else if (payload.mystery?.solved || payload.mystery?.lastGuessCorrect === false) { setPanelStep('image'); setMysteryOpen(true); }
    setSelectedId((current) => activeTerritory?.id ?? (current && payload.map.territories.some((city) => city.id === current) ? current : null));
    setPhase('map');
  }, []);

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
      const target = document.querySelector<HTMLElement>('.daily-map-quiz-column .daily-panel-close, .daily-map-quiz-column .quiz-attempt-panel-header h2');
      target?.focus();
    });
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !activeAttemptId && !rewardsDialogRef.current?.open) setSelectedId(null); };
    window.addEventListener('keydown', closeOnEscape);
    return () => { window.cancelAnimationFrame(focusFrame); window.removeEventListener('keydown', closeOnEscape); previousFocus.current?.focus(); };
  }, [selectedId, activeAttemptId]);
  const selected = data?.map.territories.find((territory) => territory.id === selectedId) ?? null;
  const activeTerritory = data?.map.territories.find((territory) => territory.attemptId === activeAttemptId || territory.status === 'ACTIVE') ?? null;
  const selectTerritory = (id: string) => {
    if (activeAttemptId) return;
    setRewardsOpen(false);
    setSelectedId(id);
    setPanelStep('launch');
    setMysteryOpen(false);
    setUseJoker(false);
    setNotice('');
  };
  const challenge = selected?.challenge ?? null;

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
      if (result.attemptId) { setActiveAttemptId(result.attemptId); setPanelStep('question'); }
      else throw new Error('Izazov nije mogao da se pokrene. Pokušaj ponovo.');
    } catch (reason) { setNotice((reason as Error).message); setStarting(false); }
    finally { setStarting(false); }
  }

  async function returnToMap() {
    setActiveAttemptId(null);
    setPanelStep(data?.mystery ? 'image' : 'launch');
    setMysteryOpen(Boolean(data?.mystery));
    setUseJoker(false);
    setNotice('');
    try { await load(); } catch (reason) { setError((reason as Error).message); setPhase('error'); }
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

  if (phase === 'loading') return <main className="daily-map-page"><MapLoading label="Pripremamo današnji kviz" /></main>;
  if (phase === 'legacy') return <LegacyTodayQuiz />;
  if (phase === 'unavailable') return <main className="daily-map-page"><section className="panel"><h1>Kviz za ovaj datum nije dostupan</h1><p>Izaberi neki od prethodnih dana iz arhive.</p><Link className="button" href="/kviz/istorija">Otvori arhivu</Link></section></main>;
  if (phase === 'error' || !data) return <main className="daily-map-page"><section className="panel"><h1>Mapa nije mogla da se učita</h1><p role="alert">{error}</p><button className="button" onClick={() => void load()}>Pokušaj ponovo</button></section></main>;

  const mystery = data.mystery;
  const solvedCount = data.progress.completedCount;
  const isComplete = solvedCount === data.progress.totalChallenges;
  const jokerAvailable = Boolean(!data.historical && selected?.status === 'UNPLAYED' && data.joker.usedCount < data.joker.limit);
  const formattedPlayDate = new Intl.DateTimeFormat('sr-Latn-RS', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${data.playDate}T12:00:00.000Z`));
  const cityPanel = selected && <section className="daily-city-panel" aria-label={`Izazov u gradu ${selected.cityName}`}>
    <header className="daily-city-panel-header"><div><p className="eyebrow">{challenge ? `PITANJE ${String(challenge.position).padStart(2, '0')} / 08` : 'TERITORIJA KVIZA'}</p>{(data.historical || selected.status !== 'UNPLAYED') && <span className={`daily-city-status status-${selected.status.toLowerCase()}`}>{data.historical ? 'Arhivski kviz' : selected.status === 'COMPLETED' ? `Završeno · ${money.format(selected.reward ?? 0)} RSD` : selected.status === 'ACTIVE' ? 'Pitanje je u toku' : 'Nije dostupno'}</span>}</div><button className="daily-panel-close" type="button" onClick={() => setSelectedId(null)} aria-label="Zatvori prikaz grada">×</button></header>
    <div className="daily-city-hero"><div><h2 tabIndex={-1}>{selected.cityName}</h2><p>{selected.areaLabel}</p></div></div>
    {challenge ? <>
      <div className="daily-challenge-card">
        <div className="daily-challenge-facts">
          <div className="daily-challenge-fact"><div className="daily-challenge-fact-copy"><span>Izazov</span><strong>{challenge.title}</strong></div><span className="daily-challenge-visual"><ChallengeIcon mode={challenge.mode}/></span></div>
          <div className="daily-challenge-fact"><div className="daily-challenge-fact-copy"><span>Kategorija</span><strong>{challenge.category}</strong></div><span className="daily-challenge-visual"><CategoryIcon category={challenge.category}/></span></div>
          <div className="daily-challenge-fact daily-challenge-duration"><div className="daily-challenge-fact-copy"><span>Vreme</span><strong>{challenge.timeLimitSec} sekundi</strong></div><span className="daily-challenge-time-ring" style={{ background: `conic-gradient(from -90deg, var(--accent-fill) ${Math.min(challenge.timeLimitSec / MAX_CHALLENGE_TIME_SEC * 100, 100)}%, var(--border) 0)` }} aria-hidden="true"><strong>{challenge.timeLimitSec}</strong></span></div>
          <div className={`daily-challenge-fact daily-challenge-prize${useJoker ? ' has-joker' : ''}`}><div className="daily-challenge-fact-copy"><span>Maksimalna nagrada</span><strong>{money.format(challenge.maxBaseAward * (useJoker ? data.joker.multiplier : 1))} <small>RSD</small></strong><button type="button" className="daily-rewards-open" onClick={() => setRewardsOpen(true)}>Vidi sve nagrade</button></div><span className="daily-challenge-prize-notes" aria-hidden="true">{Array.from({ length: useJoker ? data.joker.multiplier : 1 }, (_, index) => <DenominationImage key={index} amount={challenge.maxBaseAward} alt="" className="daily-challenge-prize-note" sizes="(max-width: 600px) 36px, 48px" />)}</span></div>
        </div>
      </div>
      <dialog ref={rewardsDialogRef} className="daily-rewards-dialog" aria-labelledby="daily-rewards-title" onClose={() => setRewardsOpen(false)} onCancel={(event) => { event.preventDefault(); setRewardsOpen(false); }}>
        <header className="daily-rewards-dialog-header"><div><p className="eyebrow">MOGUĆE NAGRADE</p><h2 id="daily-rewards-title">{challenge.title}</h2><p>{useJoker ? 'Džoker je uključen — svaka nagrada se udvostručuje.' : 'Pregled nagrada za ovo pitanje.'}</p></div><button type="button" className="daily-rewards-dialog-close" onClick={() => setRewardsOpen(false)} aria-label="Zatvori pregled nagrada">×</button></header>
        <div className="daily-rewards-list">{challenge.possibleRewards?.length ? challenge.possibleRewards.map((possibleReward, index) => <article className="daily-reward-option" key={`${possibleReward.label}-${index}`}><div className="daily-reward-option-copy"><span>{possibleReward.label}</span><strong>{money.format(possibleReward.reward * (useJoker ? data.joker.multiplier : 1))} <small>RSD</small></strong></div>{possibleReward.reward > 0 ? <span className="daily-reward-option-notes">{Array.from({ length: useJoker ? data.joker.multiplier : 1 }, (_, noteIndex) => <DenominationImage key={noteIndex} amount={possibleReward.reward} alt={`Novčanica od ${money.format(possibleReward.reward)} RSD`} className="daily-reward-option-note" sizes="(max-width: 600px) 42px, 54px" />)}</span> : <span className="daily-reward-no-note">Bez novčanice</span>}</article>) : <p className="daily-rewards-empty">Nema dostupnih podataka o nagradama.</p>}</div>
      </dialog>
      {jokerAvailable && <label className={`daily-joker-check${useJoker ? ' is-selected' : ''}`}><input type="checkbox" checked={useJoker} onChange={(event)=>setUseJoker(event.target.checked)}/><span className="daily-joker-symbol" aria-hidden="true">×{data.joker.multiplier}</span><span className="daily-joker-copy"><strong>Dnevni džoker</strong><small>{data.joker.multiplier === 2 ? 'Duplira nagradu iz ovog pitanja' : `Osvojena nagrada se množi ×${data.joker.multiplier}`}</small></span><span className="daily-joker-choice" aria-hidden="true">{useJoker ? 'Izabran' : 'Izaberi'}</span></label>}
      {!data.historical && data.joker.usedCount>=data.joker.limit && <p className="daily-joker-used">Dnevni džoker je već iskorišćen.</p>}
      {notice && <p className="daily-map-notice" role="status">{notice}</p>}
      {!data.historical && selected.status === 'UNPLAYED' && <button type="button" className="button button-with-icon daily-challenge-start" onClick={()=>void startChallenge()} disabled={starting}>{starting?'Pripremam pitanje…':`Započni pitanje ${challenge.position}`}<ArrowRight className="ui-icon" aria-hidden="true"/></button>}
      {!data.historical && selected.status === 'COMPLETED' && <p className="daily-city-completed-note">Ovaj izazov je završen. Osvojeno: <strong>{money.format(selected.reward ?? 0)} RSD</strong></p>}
      {!data.historical && selected.status === 'COMPLETED' && mystery && <button type="button" className="daily-image-reopen" onClick={() => { setPanelStep('image'); setMysteryOpen(true); }}>Otvori sliku dana <ArrowRight className="ui-icon" aria-hidden="true"/></button>}
    </> : <div className="daily-challenge-intro"><h3>{selected.label}</h3><p>U ovom gradu trenutno nema pitanja.</p></div>}
  </section>;
  const mysteryPanel = mystery && <section className={`daily-mystery-panel${mysteryOpen ? ' is-open' : ''}`} aria-label="Slika dana"><button type="button" className="daily-mystery-toggle" aria-expanded={mysteryOpen} aria-controls="daily-mystery-content" onClick={() => { if (panelStep === 'image' && mysteryOpen) { setPanelStep('launch'); setMysteryOpen(false); } else setMysteryOpen(!mysteryOpen); }}><span className="daily-mystery-toggle-copy"><strong>{data.historical ? 'Slika iz arhive' : 'Misteriozna slika'}</strong><small>{mystery.solved ? 'Pogođena' : `${mystery.revealedCount} od ${mystery.tileCount} delova otkriveno`}</small></span><span className="daily-mystery-toggle-end">{mysteryOpen ? 'Zatvori' : 'Otvori'}<span aria-hidden="true">{mysteryOpen ? '−' : '+'}</span></span><span className="daily-mystery-toggle-track" aria-hidden="true"><span style={{ width: `${mystery.tileCount ? (mystery.revealedCount / mystery.tileCount) * 100 : 0}%` }} /></span></button><div id="daily-mystery-content" className="daily-mystery-content"><header><div><p className="eyebrow">{data.historical ? 'SLIKA IZ ARHIVE' : 'MISTERIOZNA SLIKA'}</p><h2 id="daily-mystery-title">{data.historical ? 'Rešenje slike dana' : 'Pogodi sliku dana'}</h2></div>{!data.historical && <span>{mystery.revealedCount}/{mystery.tileCount}</span>}</header>
          <div className="daily-mystery-grid" role="img" aria-label={`${mystery.revealedCount} od ${mystery.tileCount} delova slike otkriveno`} style={{gridTemplateColumns:`repeat(${mystery.columns}, minmax(0,1fr))`}}>{Array.from({length:mystery.tileCount},(_,index)=>{const url=tileUrls[index];return url?<img key={index} src={url} alt="" aria-hidden="true" loading="lazy"/>:<span key={index} aria-hidden="true"/>})}</div>
          {mystery.solved || mystery.answer !== null ? <div className="daily-mystery-result"><strong>{mystery.solved ? 'Slika je pogođena' : 'Rešenje slike'}: {mystery.answer}</strong>{mystery.explanation && <p>{mystery.explanation}</p>}</div> : data.historical ? <p className="daily-mystery-hint">Slika nije bila pogođena tokom igre. Rešenje se prikazuje nakon završetka dana.</p> : <><p className="daily-mystery-bonus">Bonus za tačan odgovor sada: <strong>{money.format(mystery.nextBonus)} RSD</strong>{solvedCount<8&&<small>Posle sledećeg izazova: {money.format(mystery.nextBonusAfterOneMore)} RSD</small>}</p>
            {mystery.canGuess && !data.historical && <form className="daily-mystery-guess" onSubmit={(event)=>void submitAnswer(event)}><label htmlFor="daily-mystery-answer">Tvoj odgovor</label><div><input id="daily-mystery-answer" value={answer} onChange={(event)=>setAnswer(event.target.value)} maxLength={160} autoComplete="off"/><button className="button secondary" disabled={sendingGuess||!answer.trim()}>{sendingGuess?'Proveravam…':'Pogodi'}</button></div></form>}
            {mystery.lastGuessCorrect===false && <p className="daily-mystery-feedback" role="status">Odgovor nije tačan. Možeš da pokušaš ponovo.</p>}
            {!mystery.canGuess && !isComplete && <p className="daily-mystery-hint">Završi prvi izazov pa pokušaj. Pogodak je dostupan dok traje današnji kviz.</p>}
            {notice && <p className="daily-map-notice" role="status">{notice}</p>}
          </>}
          </div>
        </section>;
  const nextTerritory = data.historical ? null : data.map.territories.filter((territory) => territory.challenge && territory.status === 'UNPLAYED').sort((a, b) => (a.challenge?.position ?? 0) - (b.challenge?.position ?? 0))[0] ?? null;
  const focusedId = activeAttemptId ? activeTerritory?.id ?? selectedId : selectedId;
  return <main className="daily-map-page">
    <div className="daily-map-experience">
      <section className="daily-map-main" aria-label="Mapa dnevnog kviza">
      <div className="daily-map-stage"><LeafletMap outline={data.map.outlineGeoJson} territories={data.map.territories} selectedId={selectedId} focusedId={focusedId} onSelect={selectTerritory} />
        <Link href="/" className="daily-map-back"><ArrowLeft className="ui-icon" aria-hidden="true"/><span>Početna</span></Link>
        <Link href="/" className="daily-map-brand" aria-label="Teritorija · početna"><BrandLogo className="daily-map-brand-logo" /></Link>


      </div>
      </section>
      <aside className="daily-map-quiz-column" data-step={activeAttemptId ? 'question' : panelStep} aria-label={activeAttemptId ? 'Pitanje u toku' : `Izazov u gradu ${selected?.cityName ?? ''}`}>
        <header className="daily-map-progress" aria-label="Napredak dnevnog kviza">
          <div className="daily-map-progress-heading"><span>{data.historical ? 'DNEVNI IZAZOV · ARHIVA' : 'DNEVNI IZAZOV'}</span><time dateTime={data.playDate}>{formattedPlayDate}</time></div>
          <div className="daily-map-progress-values"><div className="daily-map-progress-count"><span>IZAZOVI ZAVRŠENI</span><strong>{solvedCount}<small> / {data.progress.totalChallenges}</small></strong></div><div className="daily-map-progress-reward"><span>OSVOJENO</span><strong>{money.format(data.progress.totalEarned)} <small>RSD</small></strong></div></div>
          <div className="daily-map-progress-track" role="progressbar" aria-label="Završeni izazovi" aria-valuemin={0} aria-valuemax={data.progress.totalChallenges} aria-valuenow={solvedCount}><span style={{width:`${solvedCount/data.progress.totalChallenges*100}%`}}/></div>
        </header>
        <div className="daily-map-quiz-content">
        {activeAttemptId
          ? <QuizAttempt key={activeAttemptId} attemptId={activeAttemptId} embedded onMapExit={returnToMap} cityName={activeTerritory?.cityName ?? selected?.cityName} />
          : panelStep === 'image' && mystery
            ? <section className="daily-image-step" aria-label="Sledeći korak: slika dana">
                <div className="daily-image-step-result"><span>{selected?.status === 'COMPLETED' ? 'IZAZOV ZAVRŠEN' : 'UKUPNO OSVOJENO'}</span><strong>{money.format(selected?.status === 'COMPLETED' ? selected.reward ?? 0 : data.progress.totalEarned)} <small>RSD</small></strong></div>
                <div className="daily-image-step-heading"><p className="eyebrow">SLEDEĆI KORAK</p><h1>{mystery.solved ? 'Slika dana je rešena' : 'Otkrij sliku dana'}</h1><p>{mystery.solved ? 'Pogledaj rešenje, pa nastavi na sledeći izazov.' : 'Svaki završeni izazov otkriva još delova slike. Pogodi je i osvoji dodatni bonus.'}</p></div>
                {mysteryPanel}
                {nextTerritory ? <button className="daily-image-step-next" type="button" onClick={() => selectTerritory(nextTerritory.id)}><span><small>SLEDEĆA STANICA</small><strong>{String(nextTerritory.challenge?.position ?? 1).padStart(2, '0')} · {nextTerritory.cityName}</strong></span><ArrowRight className="ui-icon" aria-hidden="true"/></button> : <button className="daily-image-step-next" type="button" onClick={() => { setSelectedId(null); setPanelStep('launch'); setMysteryOpen(false); }}><span><small>DNEVNI IZAZOV</small><strong>{isComplete ? 'Svih osam izazova je završeno' : 'Nazad na mapu'}</strong></span><ArrowRight className="ui-icon" aria-hidden="true"/></button>}
              </section>
            : selected
              ? cityPanel
              : <section className="daily-map-welcome">
                <p className="eyebrow">DNEVNI IZAZOV · {data.historical ? 'ARHIVA' : 'SRBIJA'}</p>
                <h1>{isComplete ? 'Današnji kviz je završen' : 'Izaberi grad. Kreni po nagradu.'}</h1>
                <p className="daily-map-welcome-copy">Osmislili smo osam kratkih izazova širom mape. Izaberi označeni grad da vidiš pitanje, nagradu i pravila pre početka.</p>
                {nextTerritory && !data.historical && <button className="daily-map-next-stop" type="button" onClick={() => selectTerritory(nextTerritory.id)}><span className="daily-map-next-stop-number">{String(nextTerritory.challenge?.position ?? 1).padStart(2, '0')}</span><span><small>SLEDEĆA STANICA</small><strong>{nextTerritory.cityName}</strong></span><ArrowRight className="ui-icon" aria-hidden="true"/></button>}
                {!nextTerritory && !isComplete && <p className="daily-map-welcome-hint">Izaberi grad na mapi da otvoriš sledeći izazov.</p>}
                {isComplete && <p className="daily-map-welcome-hint">Svih {data.progress.totalChallenges} izazova je završeno. Možeš ponovo da pregledaš svaki grad na mapi.</p>}
                <div className="daily-map-welcome-route" aria-hidden="true"><span/><span/><span/><span/><span/><span/><span/><span/></div>
              </section>}
        </div>
      </aside>
    </div>
  </main>;
}
