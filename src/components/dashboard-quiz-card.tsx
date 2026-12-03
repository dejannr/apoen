'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight } from '@untitledui/icons';
import { currentGuestToken, guestHeaders } from '@/client/guest-session';

type Challenge = { position: number; status: string };
type Today = { state: string; halves: { challenges: Challenge[] }[] };
type Progress = { heading: string; description: string; button: string; completed: number; current: number | null; finished: boolean };
let todayRequest: Promise<Today | null> | null = null;

function fetchToday() {
  if (!todayRequest) {
    todayRequest = fetch('/api/game/today', { headers: guestHeaders(), cache: 'no-store' })
      .then(async (response) => response.ok ? await response.json() as Today : null)
      .catch(() => null)
      .finally(() => { todayRequest = null; });
  }
  return todayRequest;
}

function describeProgress(data: Today): Progress {
  const challenges = data.halves.flatMap((half) => half.challenges).sort((a, b) => a.position - b.position);
  const active = challenges.find((challenge) => challenge.status === 'ACTIVE');
  const completed = challenges.filter((challenge) => challenge.status !== 'ACTIVE' && challenge.status !== 'NOT_STARTED').length;
  const next = challenges.find((challenge) => challenge.status === 'NOT_STARTED');

  if (data.state === 'COMPLETED' || (!next && !active && completed === 8)) {
    return { heading: 'Današnji kviz je završen · 8/8', description: 'Odgovorio/la si na sva današnja pitanja.', button: 'Pogledaj završetak kviza', completed: 8, current: null, finished: true };
  }
  if (active) {
    return { heading: `Kviz je u toku · pitanje ${active.position} od 8`, description: `Završeno ${completed} od 8 pitanja. Nastavi tamo gde si stao/la.`, button: 'Nastavi kviz', completed, current: active.position, finished: false };
  }
  if (completed > 0 && next) {
    return { heading: `Nastavljaš od pitanja ${next.position} od 8`, description: `Završeno ${completed} od 8 pitanja.`, button: 'Nastavi kviz', completed, current: next.position, finished: false };
  }
  return { heading: 'Današnji kviz je spreman', description: 'Odigraj osam izazova u dva poluvremena.', button: 'Pokreni današnji kviz', completed: 0, current: next?.position ?? 1, finished: false };
}

function QuizTicketPreview({ completed, current, finished }: { completed: number; current: number | null; finished: boolean }) {
  const renderHalf = (start: number) => <div className="quiz-ticket-half" key={start}>
    <span>{start === 1 ? 'PRVO' : 'DRUGO'} POLUVREME</span>
    <div className="quiz-ticket-steps">
      {[0, 1, 2, 3].map((offset) => {
        const position = start + offset;
        const state = position <= completed ? 'is-done' : position === current ? 'is-current' : '';
        return <i className={`quiz-ticket-step ${state}`} key={position}>{position <= completed ? '✓' : String(position).padStart(2, '0')}</i>;
      })}
    </div>
  </div>;

  return <div className="dashboard-quiz-art" aria-hidden="true">
    <div className="quiz-ticket-sheet quiz-ticket-sheet-back quiz-ticket-sheet-back-two" />
    <div className="quiz-ticket-sheet quiz-ticket-sheet-back quiz-ticket-sheet-back-one" />
    <div className="quiz-ticket-sheet quiz-ticket-sheet-front">
      <div className="quiz-ticket-header">
        <span><i />DNEVNI SET</span>
      </div>
      <div className="quiz-ticket-focus">
        <div className="quiz-ticket-question-number">
          <strong>{finished ? '08' : current ? String(current).padStart(2, '0') : '08'}</strong>
          <span>{finished ? 'ZAVRŠENO' : current ? 'PITANJE' : 'IZAZOVA'}</span>
        </div>
      </div>
      <span className="quiz-ticket-progress-bar"><i style={{ width: `${Math.max(finished ? 100 : 0, completed / 8 * 100)}%` }} /></span>
      <div className="quiz-ticket-halves">{renderHalf(1)}{renderHalf(5)}</div>
    </div>
  </div>;
}

export default function DashboardQuizCard({ available, authenticated }: { available: boolean; authenticated: boolean }) {
  const [progress, setProgress] = useState<Progress | null>(authenticated ? {
    heading: 'Učitavam tvoj napredak…',
    description: 'Proveravam stanje tvog dnevnog kviza.',
    button: 'Otvori današnji kviz',
    completed: 0,
    current: null,
    finished: false,
  } : null);

  useEffect(() => {
    if (!available || (!authenticated && !currentGuestToken())) return;
    let current = true;
    void fetchToday().then((data) => {
      if (!current) return;
      setProgress(data ? describeProgress(data) : null);
    });
    return () => { current = false; };
  }, [available, authenticated]);

  return <section className="panel dashboard-quiz-card">
    <div className="dashboard-quiz-copy">
      <h2>{available ? progress?.heading ?? 'Današnji kviz je spreman' : 'Današnji kviz još nije dostupan'}</h2>
      <p>{available ? progress?.description ?? 'Odigraj osam izazova u dva poluvremena. Tvoj gostujući napredak čuva se do sutra i možeš ga preneti na nalog.' : 'Novi dnevni set još nije objavljen.'}</p>
      {available && <Link className="button button-with-icon" href="/kviz">{progress?.button ?? 'Pokreni današnji kviz'}<ArrowRight className="ui-icon" aria-hidden="true" /></Link>}
    </div>
    <QuizTicketPreview completed={progress?.completed ?? 0} current={progress?.current ?? (available ? 1 : null)} finished={progress?.finished ?? false} />
  </section>;
}
