'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChartSquare02,
  Calendar,
  Coins01,
  Home02,
  Settings01,
  Users01,
} from '@untitledui/icons';
import ThemeToggle from '@/components/theme-toggle';

const navigation = [
  { href: '/admin/sets', label: 'Dnevni kvizovi', Icon: Calendar },
  { href: '/admin/seasons', label: 'Kolekcije', Icon: Coins01 },
  { href: '/admin/users', label: 'Igrači', Icon: Users01 },
  { href: '/admin/categories', label: 'Oblasti', Icon: Settings01 },
  { href: '/admin/statistics', label: 'Statistika', Icon: BarChartSquare02 },
];

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return <div className="admin-shell">
    <aside className="admin-sidebar">
      <Link href="/admin" className="admin-brand"><span className="admin-brand-mark"><Coins01 className="ui-icon" aria-hidden="true" /></span><span>apoen<small>ADMINISTRACIJA</small></span></Link>
      <nav aria-label="Administracija">
        <p className="admin-nav-label">MENI</p>
        {navigation.map(({ href, label, Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return <Link key={href} href={href} className={`admin-nav-link${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined}>
            <Icon className="ui-icon" aria-hidden="true" />{label}
          </Link>;
        })}
      </nav>
      <Link href="/" className="admin-home-link"><Home02 className="ui-icon" aria-hidden="true" />Nazad u apoen</Link>
    </aside>
    <div className="admin-workspace">
      <header className="admin-topbar"><span>Administracija</span><div className="admin-topbar-actions"><ThemeToggle /><Link href="/">Otvori aplikaciju <Home02 className="ui-icon" aria-hidden="true" /></Link></div></header>
      {children}
    </div>
  </div>;
}
