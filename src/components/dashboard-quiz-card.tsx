'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight } from '@untitledui/icons';
import { currentGuestToken, guestHeaders } from '@/client/guest-session';

type Challenge = { position: number; status: string };
type Today = { state: string; halves: { challenges: Challenge[] }[] };
type Progress = { heading: string; description: string; button: string };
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
    return { heading: 'Današnji kviz je završen · 8/8', description: 'Odgovorio/la si na sva današnja pitanja.', button: 'Pogledaj završetak kviza' };
  }
  if (active) {
    return { heading: `Kviz je u toku · pitanje ${active.position} od 8`, description: `Završeno ${completed} od 8 pitanja. Nastavi tamo gde si stao/la.`, button: 'Nastavi kviz' };
  }
  if (completed > 0 && next) {
    return { heading: `Nastavljaš od pitanja ${next.position} od 8`, description: `Završeno ${completed} od 8 pitanja.`, button: 'Nastavi kviz' };
  }
  return { heading: 'Današnji kviz je spreman', description: 'Odigraj osam izazova u dva poluvremena.', button: 'Pokreni današnji kviz' };
}

export default function DashboardQuizCard({ available, authenticated }: { available: boolean; authenticated: boolean }) {
  const [progress, setProgress] = useState<Progress | null>(authenticated ? {
    heading: 'Učitavam tvoj napredak…',
    description: 'Proveravam stanje tvog dnevnog kviza.',
    button: 'Otvori današnji kviz',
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
    <h2>{available ? progress?.heading ?? 'Današnji kviz je spreman' : 'Današnji kviz još nije dostupan'}</h2>
    <p>{available ? progress?.description ?? 'Odigraj osam izazova u dva poluvremena. Tvoj gostujući napredak čuva se do sutra i možeš ga preneti na nalog.' : 'Novi dnevni set još nije objavljen.'}</p>
    {available && <Link className="button button-with-icon" href="/kviz">{progress?.button ?? 'Pokreni današnji kviz'}<ArrowRight className="ui-icon" aria-hidden="true" /></Link>}
  </section>;
}
