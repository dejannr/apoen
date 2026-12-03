'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Coins01, Home02, Image01, Settings01, Trophy01, User01 } from '@untitledui/icons';
import SignOut from '@/components/sign-out';
import ThemeToggle from '@/components/theme-toggle';

export default function MobileSiteMenu({ userName, userRole }: { userName?: string | null; userRole?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOnOutsidePress);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOnOutsidePress);
    };
  }, [open]);

  const close = () => setOpen(false);
  return <div className="mobile-site-menu" ref={root} role={open ? 'dialog' : undefined} aria-modal={open || undefined} aria-label={open ? 'Meni aplikacije' : undefined}>
    <button
      type="button"
      className={`mobile-menu-trigger${open ? ' is-open' : ''}`}
      aria-label={open ? 'Zatvori meni' : 'Otvori meni'}
      aria-expanded={open}
      aria-controls="mobile-site-menu-panel"
      onClick={() => setOpen(value => !value)}
    >
      <span className={`mobile-menu-icon${open ? ' is-open' : ''}`} aria-hidden="true"><i /><i /><i /></span>
    </button>
    {open && <div className="mobile-menu-panel" id="mobile-site-menu-panel">
      {userName && <div className="mobile-menu-account">
        <span className="account-avatar" aria-hidden="true">{userName.slice(0, 1).toLocaleUpperCase('sr-Latn')}</span>
        <span><small>Ulogovan/a kao</small><strong>{userName}</strong></span>
      </div>}
      <nav className="mobile-menu-nav" aria-label="Glavna navigacija">
        <Link href="/" className="site-nav-link" onClick={close}><Home02 className="ui-icon" aria-hidden="true" />Igraj</Link>
        <Link href="/banka" className="site-nav-link" onClick={close}><Coins01 className="ui-icon" aria-hidden="true" />Banka</Link>
        <Link href="/kolekcija" className="site-nav-link" onClick={close}><Image01 className="ui-icon" aria-hidden="true" />Kolekcija</Link>
        <Link href="/rang-lista" className="site-nav-link" onClick={close}><Trophy01 className="ui-icon" aria-hidden="true" />Rang-lista</Link>
      </nav>
      {userName ? <div className="mobile-menu-account-links">
        {userRole === 'ADMIN' && <Link href="/admin/sets" onClick={close}><Settings01 className="ui-icon" aria-hidden="true" />Administracija</Link>}
        <Link href="/profil" onClick={close}><User01 className="ui-icon" aria-hidden="true" />Profil</Link>
        <SignOut />
      </div> : <div className="mobile-menu-auth">
        <Link href="/login" className="site-login" onClick={close}>Prijava</Link>
        <Link href="/register" className="site-register" onClick={close}>Napravi nalog</Link>
      </div>}
      <div className="mobile-menu-theme"><ThemeToggle /></div>
    </div>}
  </div>;
}
