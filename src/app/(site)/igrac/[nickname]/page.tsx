import Image from 'next/image';
import { notFound } from 'next/navigation';
import { db } from '@/server/db';
import { monthBounds } from '@/server/calendar';

export const dynamic = 'force-dynamic';

const money = new Intl.NumberFormat('sr-Latn-RS');
const month = new Intl.DateTimeFormat('sr-Latn-RS', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function seasonName(year: number, monthNumber: number) {
  return month.format(new Date(Date.UTC(year, monthNumber - 1, 1)));
}

export default async function PublicProfile({ params }: { params: Promise<{ nickname: string }> }) {
  const nickname = (await params).nickname;
  const user = await db.user.findFirst({
    where: { nicknameKey: nickname.normalize('NFC').toLowerCase(), status: 'ACTIVE', isGuest: false },
    select: {
      id: true,
      nickname: true,
      collectibles: {
        include: {
          season: { select: { year: true, month: true, collectibleTheme: true } },
          tier: { select: { tierName: true, assetId: true, assetAlt: true } },
        },
        orderBy: { awardedAt: 'desc' },
      },
      totals: {
        where: { season: { status: { in: ['PUBLISHED', 'CLOSED'] } } },
        orderBy: [{ season: { year: 'desc' } }, { season: { month: 'desc' } }],
        take: 12,
        include: { season: { select: { year: true, month: true, status: true } } },
      },
    },
  });
  if (!user) notFound();

  const { year, month: monthNumber } = monthBounds();
  const season = await db.season.findFirst({ where: { year, month: monthNumber, status: 'PUBLISHED' }, select: { id: true, year: true, month: true } });
  const total = season ? await db.seasonTotal.findUnique({ where: { userId_seasonId: { userId: user.id, seasonId: season.id } }, select: { totalAmount: true } }) : null;
  const rank = season && total
    ? await db.seasonTotal.count({ where: { seasonId: season.id, totalAmount: { gt: total.totalAmount }, user: { status: 'ACTIVE', isGuest: false } } }) + 1
    : null;
  const initials = [...user.nickname.trim()].slice(0, 2).join('').toLocaleUpperCase('sr-Latn-RS');

  return <main className="public-profile-page">
    <header className="public-profile-hero">
      <p className="eyebrow">JAVNI PROFIL</p>
      <div className="public-profile-identity">
        <div className="public-profile-avatar" aria-hidden="true">{initials}</div>
        <div><h1>{user.nickname}</h1><p>Profil igrača na Teritoriji</p></div>
      </div>
      <div className="public-profile-stats" aria-label="Sezonski podaci igrača">
        <article><span>SEZONA</span><strong>{season ? seasonName(season.year, season.month) : 'Nema aktivne sezone'}</strong><small>{total ? `${money.format(total.totalAmount)} RSD osvojeno` : 'Još nema rezultata'}</small></article>
        <article><span>PLASMAN</span><strong>{rank ? `#${rank}` : '—'}</strong><small>{rank ? 'U tekućoj sezoni' : 'Još nije rangiran'}</small></article>
        <article><span>TRAJNA KOLEKCIJA</span><strong>{user.collectibles.length}</strong><small>{user.collectibles.length === 1 ? 'osvojen predmet' : 'osvojenih predmeta'}</small></article>
      </div>
    </header>

    <section className="public-profile-section">
      <header className="public-profile-section-heading"><div><p className="eyebrow">OSVOJENO</p><h2>Kolekcija</h2></div><span>{user.collectibles.length}</span></header>
      {user.collectibles.length ? <div className="public-collectible-grid">
        {user.collectibles.map((collectible) => <article className="public-collectible-card" key={collectible.seasonId}>
          <div className="public-collectible-art">
            <Image src={`/api/assets/${collectible.tier.assetId}`} alt={collectible.tier.assetAlt} width={160} height={160} unoptimized />
          </div>
          <div className="public-collectible-copy"><span>{seasonName(collectible.season.year, collectible.season.month)}</span><h3>{collectible.tier.tierName}</h3><p>{collectible.season.collectibleTheme}</p></div>
          <div className="public-collectible-result"><span>Zbir sezone</span><strong>{money.format(collectible.finalAmount)} RSD</strong><small>{collectible.finalRank ? `Plasman #${collectible.finalRank}` : 'Sezona završena'}</small></div>
        </article>)}
      </div> : <div className="public-profile-empty"><strong>Kolekcija još čeka prvi predmet</strong><p>Osvojeni predmeti iz završenih sezona pojaviće se ovde.</p></div>}
    </section>

    <section className="public-profile-section">
      <header className="public-profile-section-heading"><div><p className="eyebrow">PRETHODNE SEZONE</p><h2>Rezultati</h2></div><span>{user.totals.length}</span></header>
      {user.totals.length ? <ol className="public-profile-history">
        {user.totals.map((entry) => <li key={entry.seasonId}>
          <span className="public-history-period">{seasonName(entry.season.year, entry.season.month)}</span>
          <span className="public-history-status">{entry.season.status === 'CLOSED' ? 'Završena sezona' : 'Sezona u toku'}</span>
          <strong>{money.format(entry.totalAmount)} <small>RSD</small></strong>
          <span className="public-history-rank">{entry.finalRank ? `#${entry.finalRank}` : '—'}</span>
        </li>)}
      </ol> : <div className="public-profile-empty"><strong>Nema prethodnih rezultata</strong><p>Sezonski rezultati će se pojaviti ovde nakon prve odigrane sezone.</p></div>}
    </section>
  </main>;
}
