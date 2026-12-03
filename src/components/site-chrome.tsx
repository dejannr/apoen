import Link from 'next/link';
import { getServerSession } from 'next-auth';
import { ArrowUpRight, ChevronDown, Coins01, Home02, Image01, Settings01, Trophy01, User01 } from '@untitledui/icons';
import { authOptions } from '@/server/auth';
import SignOut from '@/components/sign-out';
import ThemeToggle from '@/components/theme-toggle';
import MobileSiteMenu from '@/components/mobile-site-menu';

export default async function SiteChrome({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);
  const user = session?.user as { name?: string | null; role?: string } | undefined;

  return <div className="site-frame">
    <header className="site-header">
      <Link href="/" className="site-brand" aria-label="apoen · početna">
        <span className="site-brand-mark" aria-hidden="true">a</span><span>apoen</span>
      </Link>
      <nav className="site-nav" aria-label="Glavna navigacija">
        <Link href="/" className="site-nav-link"><Home02 className="ui-icon" aria-hidden="true" />Igraj</Link>
        <Link href="/banka" className="site-nav-link"><Coins01 className="ui-icon" aria-hidden="true" />Banka</Link>
        <Link href="/kolekcija" className="site-nav-link"><Image01 className="ui-icon" aria-hidden="true" />Kolekcija</Link>
        <Link href="/rang-lista" className="site-nav-link"><Trophy01 className="ui-icon" aria-hidden="true" />Rang-lista</Link>
      </nav>
      <div className="site-header-actions">
        {user ? <details className="account-menu site-account-menu">
          <summary><span className="account-avatar" aria-hidden="true">{(user.name || 'I').slice(0, 1).toLocaleUpperCase('sr-Latn')}</span><span className="account-name">{user.name || 'Moj nalog'}</span><ChevronDown className="ui-icon account-chevron" aria-hidden="true" /></summary>
          <div className="account-dropdown">
            {user.role === 'ADMIN' && <Link href="/admin/sets"><Settings01 className="ui-icon" aria-hidden="true" />Administracija</Link>}
            <Link href="/profil"><User01 className="ui-icon" aria-hidden="true" />Profil</Link>
            <SignOut />
          </div>
        </details> : <div className="site-auth-links"><Link href="/login" className="site-login">Prijava</Link><Link href="/register" className="site-register">Napravi nalog<ArrowUpRight className="ui-icon" aria-hidden="true" /></Link></div>}
        <ThemeToggle />
      </div>
      <MobileSiteMenu userName={user?.name} userRole={user?.role} />
    </header>

    <div className="site-content">{children}</div>

    <footer className="site-footer">
      <div className="site-footer-main">
        <div className="site-footer-brand-block"><Link href="/" className="site-footer-brand"><span className="site-footer-brand-mark" aria-hidden="true">a</span><span className="site-footer-brand-name">apoen</span></Link><p>Dnevni kviz. Znanje koje se isplati.</p></div>
        <nav className="site-footer-links" aria-label="Korisni linkovi">
          <Link href="/">Početna</Link><Link href="/pravila">Pravila igre</Link><Link href="/rang-lista">Rang-lista</Link>
          {user ? <><Link href="/banka">Banka</Link><Link href="/kolekcija">Kolekcija</Link><Link href="/profil">Profil</Link></> : <><Link href="/login">Prijava</Link><Link href="/register">Registracija</Link></>}
        </nav>
      </div>
      <div className="site-footer-bottom"><span>© {new Date().getFullYear()} apoen</span><span>Igraj svaki dan</span></div>
    </footer>
  </div>;
}
