'use client';
import { ArrowRight, XClose } from '@untitledui/icons';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import RewardReveal from '@/components/reward-reveal';
import { guestHeaders } from '@/client/guest-session';
import { gameModeLabel } from '@/domain/game-copy';

const money = new Intl.NumberFormat('sr-Latn-RS');
type ReviewOption = { id: string; label: string; value?: string | null; position?: number; correctPosition?: number };
type Review = { mode: string; details: { selected?: ReviewOption[]; correct?: ReviewOption[]; total?: string; target?: string | null; unit?: string | null; allCorrect?: boolean; comparisons?: { id: string; label: string; value: string | null; chosen: string; correct: string; wasCorrect: boolean }[]; referenceLabel?: string; referenceValue?: string | null; direction?: string } };

type Snapshot = {
  attemptId: string;
  mapGame?: boolean;
  position: number;
  status: string;
  revision: number;
  expiresAt: string;
  serverNow: string;
  mode: string;
  title: string;
  prompt: string;
  publicConfig: Record<string, unknown>;
  options: { id: string; label: string; sortOrder: number }[];
  acceptedOptionIds: string[];
  step: number;
  potentialReward: number;
  canCashOut: boolean;
  rewardLadder: { label: string; reward: number }[];
  jokerUsed?: boolean;
  result?: { reward: number | null; payout: number; jokerUsed: boolean; jokerMultiplier?: number; reason: string | null; finishedAt: string | null } | null;
  review?: Review | null;
};

export default function QuizAttempt({ attemptId: routeAttemptId, embedded = false, onMapExit, cityName }: { attemptId: string; embedded?: boolean; onMapExit?: () => void; cityName?: string }) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [picked, setPicked] = useState<string[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaveWarning, setLeaveWarning] = useState(false);
  const [leaveDestination, setLeaveDestination] = useState<string | null>(null);
  const deadline = useRef(0);
  const timeoutRequested = useRef(false);
  const id = routeAttemptId;

  useEffect(() => {
    let active = true;
    void fetch(`/api/attempts/${routeAttemptId}`, { headers: guestHeaders(), cache: 'no-store' }).then((response) => response.json()).then((data) => {
      if (active) setSnapshot(data);
    }).catch(() => { if (active) setMessage('Pitanje nije moglo da se učita. Proveri vezu i pokušaj ponovo.'); });
    return () => { active = false; };
  }, [routeAttemptId]);

  const attemptId = snapshot?.attemptId;
  const expiresAt = snapshot?.expiresAt;
  const serverNow = snapshot?.serverNow;
  const attemptStatus = snapshot?.status;
  useEffect(() => {
    if (!attemptId || !expiresAt || !serverNow || !attemptStatus) return;
    const remainingAtSync = Date.parse(expiresAt) - Date.parse(serverNow);
    deadline.current = performance.now() + Math.max(0, remainingAtSync);
    timeoutRequested.current = false;
    const update = () => {
      const remaining = Math.max(0, Math.ceil((deadline.current - performance.now()) / 1000));
      setSeconds(remaining);
      if (remaining === 0 && attemptStatus === 'ACTIVE' && id && !timeoutRequested.current) {
        timeoutRequested.current = true;
        void fetch(`/api/attempts/${id}`, { headers: guestHeaders(), cache: 'no-store' })
          .then((response) => response.json())
          .then((data) => setSnapshot(data))
          .catch(() => setMessage('Veza je prekinuta. Pokušaj osvežavanje; serverski tajmer se nastavlja.'));
      }
    };
    update();
    const timer = window.setInterval(update, 250);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [attemptId, expiresAt, serverNow, attemptStatus, id]);

  useEffect(() => {
    if (embedded || !id || snapshot?.status !== 'ACTIVE') return;
    const attemptUrl = window.location.href;
    const guardState = { ...(window.history.state ?? {}), apoenQuizGuard: id };
    window.history.pushState(guardState, '', attemptUrl);
    const guardBack = (event: PopStateEvent) => {
      event.stopImmediatePropagation();
      const poppedUrl = new URL(window.location.href);
      const destination = poppedUrl.origin === window.location.origin ? `${poppedUrl.pathname}${poppedUrl.search}${poppedUrl.hash}` : '/';
      window.history.pushState(guardState, '', attemptUrl);
      setLeaveDestination(destination);
      setLeaveWarning(true);
    };
    window.addEventListener('popstate', guardBack, true);
    return () => window.removeEventListener('popstate', guardBack, true);
  }, [embedded, id, snapshot?.status]);

  async function act(kind: string, payload: Record<string, unknown> = {}): Promise<boolean> {
    if (!snapshot || busy) return false;
    setBusy(true);
    try {
      const response = await fetch(`/api/attempts/${id}/action`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...guestHeaders() },
        body: JSON.stringify({ requestId: crypto.randomUUID(), expectedRevision: snapshot.revision, kind, payload }),
      });
      const data = await response.json();
      if (!response.ok) {
        setMessage(data.error ?? 'Greška');
        if (response.status === 409) {
          const fresh = await fetch(`/api/attempts/${id}`, { headers: guestHeaders(), cache: 'no-store' }).then((result) => result.json());
          setSnapshot(fresh);
        }
        return false;
      }
      if (data.status === 'ACTIVE') {
        const fresh = await fetch(`/api/attempts/${id}`, { headers: guestHeaders(), cache: 'no-store' }).then((result) => result.json());
        setSnapshot(fresh);
        setPicked([]);
      } else {
        const fresh = await fetch(`/api/attempts/${id}`, { headers: guestHeaders(), cache: 'no-store' }).then((result) => result.json());
        setSnapshot(fresh);
      }
      setMessage('');
      return true;
    } catch {
      setMessage('Veza je prekinuta. Tajmer se nastavlja; proveri stanje pre ponovnog slanja.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function confirmLeave() {
    const destination = leaveDestination;
    setLeaveWarning(false);
    setLeaveDestination(null);
    const abandoned = await act('ABANDON');
    if (abandoned) {
      if (embedded) onMapExit?.();
      else if (destination) router.replace(destination);
    }
  }

  if (!snapshot) return <div className={embedded ? 'quiz-attempt-loading' : undefined} role="status">{message || 'Učitavanje izazova…'}</div>;

  const finished = snapshot.status !== 'ACTIVE';
  const mode = snapshot.mode;
  const config = snapshot.publicConfig;
  const review = snapshot.review;
  const details = review?.details;
  const selectedIds = new Set(details?.selected?.map((option) => option.id) ?? []);
  const correctIds = new Set(details?.correct?.map((option) => option.id) ?? []);
  const displayedOptions = snapshot.options.filter((option) => mode !== 'ORDER' || !snapshot.acceptedOptionIds.includes(option.id));
  const comparisons = details?.comparisons ?? [];
  const resultAmount = snapshot.result?.reward ?? 0;
  const reason = snapshot.result?.reason ?? '';
  const unanswered = reason === 'TIMEOUT' || reason === 'ABANDONED';
  const isCorrect = mode === 'EDGE' ? resultAmount > 0 : mode === 'CONFIDENCE' ? Boolean(details?.allCorrect) : reason !== 'WRONG' && !unanswered;
  const resultMessage = unanswered ? 'Bez odgovora' : isCorrect ? 'Tačno' : 'Netačno';
  const resultTone = unanswered ? '' : isCorrect ? 'good' : 'bad';
  const Root = embedded ? 'section' : 'main';
  return <Root className={embedded ? 'quiz-attempt-embedded' : undefined} aria-label={embedded ? 'Aktivno pitanje' : undefined}>
    {embedded && <header className="quiz-attempt-panel-header"><div><p className="eyebrow">PITANJE {String(snapshot.position).padStart(2, '0')} / 08{finished ? ' · REZULTAT' : ''}</p><h2 tabIndex={-1}>{cityName || snapshot.title}</h2></div><div className="quiz-attempt-header-actions"><span className={`quiz-attempt-clock${!finished && seconds < 10 ? ' urgent' : ''}`}>{finished ? `${money.format(snapshot.result?.payout ?? resultAmount)} RSD` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}</span>{!finished && <button className="quiet abandon-question" type="button" disabled={busy} onClick={() => { setLeaveDestination(null); setLeaveWarning(true); }}><XClose aria-hidden="true"/><span>Odustani</span></button>}</div></header>}
    <div className="gamehead"><span>{snapshot.position}. pitanje · {snapshot.title}</span><strong className={!finished && seconds < 10 ? 'urgent' : ''}>{finished ? `${money.format(snapshot.result?.payout ?? resultAmount)} RSD` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}</strong></div>
    <section className={`panel question-card${finished ? ' question-finished' : ''}`}>
      <p className="eyebrow">{gameModeLabel(mode)}{finished ? ' · REZULTAT' : ''}</p>
      <h1 className="gameprompt">{snapshot.prompt}</h1>
      {mode === 'EDGE' && <p>{finished ? 'Ciljani zbir' : 'Cilj'}: <strong>{String(config.target)} {String(config.unit ?? '')}</strong></p>}

      {finished && mode === 'CONFIDENCE' && <div className="options" aria-label="Odgovori i tačnost">{snapshot.options.map((option) => {
        const chosen = selectedIds.has(option.id);
        const correct = correctIds.has(option.id);
        const state = correct ? 'review-correct' : chosen ? 'review-wrong' : '';
        const label = correct && chosen ? 'Tačno · tvoj odgovor' : correct ? 'Tačan odgovor' : chosen ? 'Tvoj odgovor' : '';
        return <div className={`option review-option ${state}`} key={option.id}><span>{option.label}</span><strong>{label}</strong></div>;
      })}</div>}

      {finished && mode === 'EDGE' && <div className="options" aria-label="Tvoji izabrani odgovori">{snapshot.options.map((option) => {
        const chosen = selectedIds.has(option.id);
        return <div className={`option review-option${chosen ? ' review-selected' : ''}`} key={option.id}><span>{option.label}</span><strong>{chosen ? 'Tvoj izbor' : ''}</strong></div>;
      })}</div>}
      {finished && mode === 'EDGE' && <div className={`inline-answer-summary ${resultTone}`}><span>Zbir: <strong>{details?.total} {details?.unit}</strong></span><span>Cilj: <strong>{details?.target} {details?.unit}</strong></span></div>}

      {finished && mode === 'ORDER' && <div className="order-review" aria-label="Tačan redosled odgovora">{details?.correct?.map((answer) => {
        const chosen = details.selected?.find((item) => item.id === answer.id);
        const aligned = Boolean(chosen && chosen.position === answer.position);
        return <article className={`order-review-row${aligned ? ' review-correct' : ''}`} key={answer.id}><span className="order-number">{answer.position}</span><span className="order-answer">{answer.label}</span>{chosen && <strong className={aligned ? 'answer-mark good' : 'answer-mark bad'}>{aligned ? 'Tvoj odgovor · tačno' : `Tvoj izbor bio je broj ${chosen.position}`}</strong>}</article>;
      })}</div>}

      {finished && mode === 'HIGH_LOW' && <div className="high-low-review" aria-label="Tvoji odgovori i tačna poređenja"><p>{details?.referenceLabel}: <strong>{details?.referenceValue} {String(config.unit ?? '')}</strong></p>{comparisons.map((answer,index) => <article className={`high-low-row ${answer.wasCorrect ? 'review-correct' : 'review-wrong'}`} key={answer.id}><span className="order-number">{index+1}</span><span className="order-answer">{answer.label} · {answer.value}</span><span>Tvoj izbor: <strong>{answer.chosen === 'GREATER' ? 'Veće' : 'Manje'}</strong></span><strong>{answer.wasCorrect ? 'Tačno' : `Tačno je: ${answer.correct === 'GREATER' ? 'Veće' : 'Manje'}`}</strong></article>)}</div>}

      {!finished && mode !== 'HIGH_LOW' && <div className="options">{displayedOptions.map((option) => {
        const chosen = picked.includes(option.id) || snapshot.acceptedOptionIds.includes(option.id);
        return <button disabled={busy} className={chosen ? 'option chosen' : 'option'} key={option.id} onClick={() => {
          if (mode === 'ORDER') void act('PICK_NEXT', { optionId: option.id });
          else {
            if (mode === 'EDGE' && !chosen && picked.length >= Number(config.pickCount)) {
              setMessage(`Možeš da izabereš tačno ${String(config.pickCount)} odgovora.`);
              return;
            }
            setMessage('');
            setPicked(chosen ? picked.filter((id) => id !== option.id) : [...picked, option.id]);
          }
        }}>{option.label}</button>;
      })}</div>}
      {!finished && mode === 'HIGH_LOW' && <><div className="options"><div className="option chosen">{snapshot.options[0]?.label}</div></div><div className="controls"><button disabled={busy} onClick={() => void act('COMPARE', { choice: 'GREATER', step: snapshot.step })}>Veće</button><button disabled={busy} onClick={() => void act('COMPARE', { choice: 'LESS', step: snapshot.step })}>Manje</button></div></>}
      {!finished && mode === 'EDGE' && <p>Izabrano {picked.length} / {String(config.pickCount)}</p>}
      {!finished && (mode === 'EDGE' || mode === 'CONFIDENCE') && <button className="button" disabled={busy || picked.length === 0 || (mode === 'EDGE' && picked.length !== Number(config.pickCount))} onClick={() => void act('SUBMIT_SELECTION', { optionIds: picked })}>Potvrdi odgovor</button>}
      {!finished && (mode === 'ORDER' || mode === 'HIGH_LOW') && <div className="quiz-cashout-panel"><div className="quiz-cashout-copy"><span>{snapshot.step} tačnih odgovora</span><small>Potencijalna nagrada</small><strong>{money.format(snapshot.potentialReward)} <small>RSD</small></strong></div><button className="quiz-cashout-button" disabled={busy || !snapshot.canCashOut} onClick={() => void act('CASH_OUT')}>Uzmi novac <ArrowRight aria-hidden="true"/></button></div>}
      {!finished && !embedded && <button className="quiet" disabled={busy} onClick={() => { setLeaveDestination(null); setLeaveWarning(true); }}>Odustani</button>}
      {message && <p role="alert">{message}</p>}

      {finished && <div className={`inline-result ${resultTone}`} role="status">
        <div><strong className="inline-result-title">{resultMessage}</strong><span>Osvojeno: {money.format(snapshot.result?.payout ?? resultAmount)} RSD</span></div>
        {snapshot.result?.jokerUsed && <p className="joker-active">Džoker · nagrada ×{snapshot.result.jokerMultiplier ?? 2}</p>}
        <RewardReveal amount={resultAmount} count={snapshot.result?.jokerUsed ? snapshot.result.jokerMultiplier ?? 2 : 1} />
        {embedded ? <button className="button button-with-icon" type="button" onClick={() => onMapExit?.()}>Dalje<ArrowRight className="ui-icon" aria-hidden="true" /></button> : snapshot.mapGame ? <button className="button button-with-icon" type="button" onClick={() => router.push('/kviz')}>{snapshot.position < 8 ? 'Dalje' : 'Završi kviz'}<ArrowRight className="ui-icon" aria-hidden="true" /></button> : <Link className="button button-with-icon" href="/kviz">{snapshot.position < 8 ? 'Dalje' : 'Pogledaj konačan rezultat'}<ArrowRight className="ui-icon" aria-hidden="true" /></Link>}
      </div>}
    </section>
    {leaveWarning && <div className="leave-backdrop"><section className="leave-dialog" role="dialog" aria-modal="true" aria-labelledby="leave-title">
      <h2 id="leave-title">Napusti pitanje?</h2>
      <p>Ne možeš da se vratiš na ovo pitanje. Biće preskočeno bez poena.</p>
      <div className="controls"><button className="button secondary" disabled={busy} onClick={() => { setLeaveWarning(false); setLeaveDestination(null); }}>Ostani na pitanju</button><button className="button" disabled={busy} onClick={() => void confirmLeave()}>Napusti pitanje</button></div>
    </section></div>}
  </Root>;
}
