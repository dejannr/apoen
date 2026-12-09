'use client';
import IconLink from '@/components/ui/icon-link';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { signIn } from 'next-auth/react';
import { claimGuestSession } from '@/client/guest-session';
import CityField from '@/components/city-field';

export default function Register() {
  const router = useRouter();
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const cityChoice = String(form.get('cityChoice') ?? '');
    const city = cityChoice === '__other__' ? String(form.get('otherCity') ?? '') : cityChoice;
    const response = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: form.get('email'), nickname: form.get('nickname'), password: form.get('password'), city }),
    });
    const data = await response.json();
    if (!response.ok) { setError(data.error); return; }
    const login = await signIn('credentials', { email: form.get('email'), password: form.get('password'), redirect: false });
    if (login?.error) { router.push('/login'); return; }
    await claimGuestSession();
    router.push('/');
  }

  return <main><section className="auth">
    <IconLink href="/">Teritorija</IconLink><h1>Napravi nalog</h1>
    <form onSubmit={submit}>
      <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254}/></label>
      <label>Nadimak<input name="nickname" autoComplete="nickname" required minLength={3} maxLength={24}/></label>
      <CityField />
      <label>Lozinka<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128}/></label>
      <button>Registracija</button>{error&&<p role="alert">{error}</p>}
    </form>
    <p>Već imaš nalog? <Link href="/login">Prijavi se</Link></p>
  </section></main>;
}
