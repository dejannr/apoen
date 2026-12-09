'use client';
import IconLink from '@/components/ui/icon-link';
import { signIn } from 'next-auth/react';
import Link from 'next/link';import{useRouter}from'next/navigation';
import { FormEvent,useState } from 'react';
import { claimGuestSession } from '@/client/guest-session';
export default function Login(){const router=useRouter();const [error,setError]=useState('');async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);const r=await signIn('credentials',{email:f.get('email'),password:f.get('password'),redirect:false});if(r?.error)setError('Email ili lozinka nisu ispravni.');else{await claimGuestSession();router.push('/');}}return <main><section className="auth"><IconLink href="/">Teritorija</IconLink><h1>Prijavi se</h1><form onSubmit={submit}><label>Email<input name="email" type="email" required autoComplete="email"/></label><label>Lozinka<input name="password" type="password" required autoComplete="current-password"/></label><button>Prijava</button>{error&&<p role="alert">{error}</p>}</form><p><Link href="/forgot-password">Zaboravljena lozinka?</Link></p><p>Nemaš nalog? <Link href="/register">Registruj se</Link></p></section></main>}
