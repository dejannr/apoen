import IconLink from '@/components/ui/icon-link';
import ProfileCity from '@/components/profile-city';
import { authOptions } from '@/server/auth';
import { db } from '@/server/db';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

const money = new Intl.NumberFormat('sr-Latn-RS');
const seasonDate = new Intl.DateTimeFormat('sr-Latn-RS', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const createdDate = new Intl.DateTimeFormat('sr-Latn-RS', { dateStyle: 'long', timeZone: 'Europe/Belgrade' });

function seasonName(year: number, month: number) {
  return seasonDate.format(new Date(Date.UTC(year, month - 1, 1)));
}

export default async function Profile() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect('/login');

  const userId = (session.user as { id: string }).id;
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      nickname: true,
      email: true,
      city: true,
      createdAt: true,
      collectibles: { include: { season: true, tier: true }, orderBy: { awardedAt: 'desc' } },
    },
  });
  if (!user) redirect('/login');

  const initials = [...user.nickname.trim()].slice(0, 2).join('').toLocaleUpperCase('sr-Latn-RS');

  return <main className="profile-page">
    <header className="profile-heading">
      <p className="eyebrow">MOJ NALOG</p>
      <h1>Moj profil</h1>
      <p>Podaci o nalogu, rezultati sezona i tvoja trajna kolekcija.</p>
    </header>

    <section className="profile-identity" aria-label="Podaci naloga">
      <div className="profile-avatar" aria-hidden="true">{initials}</div>
      <div className="profile-identity-copy">
        <span>NADIMAK</span>
        <h2>{user.nickname}</h2>
        <p>Nalog je otvoren {createdDate.format(user.createdAt)}</p>
      </div>
      <IconLink className="profile-public-link" direction="forward" href={`/igrac/${encodeURIComponent(user.nickname)}`}>Javni profil</IconLink>
      <div className="profile-email"><span>Email naloga</span><strong>{user.email}</strong></div>
    </section>

    <ProfileCity city={user.city} />

    <section className="profile-section">
      <header className="profile-section-heading">
        <div><p className="eyebrow">OSVOJENI PREDMETI</p><h2>Trajna kolekcija</h2></div>
        <span className="profile-count">{user.collectibles.length} {user.collectibles.length === 1 ? 'predmet' : 'predmeta'}</span>
      </header>
      {user.collectibles.length ? <ul className="profile-record-list profile-collection-list">
        {user.collectibles.map((collectible) => <li key={collectible.seasonId}>
          <span className="profile-record-mark profile-collectible-mark" aria-hidden="true">✦</span>
          <span className="profile-record-main"><strong>{collectible.tier.tierName}</strong><small>{seasonName(collectible.season.year, collectible.season.month)} · {collectible.season.collectibleTheme}</small></span>
          <strong className="profile-record-value">{money.format(collectible.finalAmount)} <small>RSD</small></strong>
        </li>)}
      </ul> : <div className="profile-empty"><strong>Kolekcija je trenutno prazna</strong><p>Završavaj sezone i osvajaj predmete koji ostaju na tvom profilu.</p><IconLink className="profile-inline-link" direction="forward" href="/kolekcija">Pogledaj kolekciju</IconLink></div>}
    </section>
  </main>;
}
