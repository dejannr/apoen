'use client';

import { FormEvent, useState } from 'react';
import { SearchLg, UserCheck01, UserMinus01 } from '@untitledui/icons';

type Player = {
  id: string;
  nickname: string;
  city: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | 'DISABLED';
  role: 'PLAYER' | 'ADMIN';
  createdAt: string | Date;
  _count: { attempts: number };
};

const roleLabels = { PLAYER: 'Igrač', ADMIN: 'Administrator' };
const statusLabels = { ACTIVE: 'Aktivan', SUSPENDED: 'Suspendovan', DISABLED: 'Isključen' };
const dateFormat = new Intl.DateTimeFormat('sr-Latn-RS', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Belgrade' });

export default function PlayerDirectory({ initialPlayers, currentAdminId }: { initialPlayers: Player[]; currentAdminId: string }) {
  const [players, setPlayers] = useState(initialPlayers);
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState('');
  const [message, setMessage] = useState('');

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    try {
      const response = await fetch(`/api/admin/users${params.size ? `?${params}` : ''}`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error('Lista igrača trenutno nije dostupna.');
      setPlayers(Array.isArray(data) ? data : []);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Pretraga nije uspela.');
    }
  }

  async function toggleStatus(player: Player) {
    const status = player.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    setBusyId(player.id);
    setMessage('');
    try {
      const response = await fetch(`/api/admin/users/${player.id}/status`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error === 'CANNOT_SUSPEND_SELF' ? 'Ne možeš da promeniš status svog naloga.' : 'Status igrača nije promenjen.');
      setPlayers((current) => current.map((row) => row.id === player.id ? { ...row, status: result.status } : row));
      setMessage(`Status naloga „${player.nickname}” je promenjen.`);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Status igrača nije promenjen.');
    } finally { setBusyId(''); }
  }

  return <main className="admin-content">
    <p className="eyebrow">ZAJEDNICA · NALOZI</p>
    <div className="admin-list-heading"><div><h1>Igrači</h1><p>Pregled naloga i njihove aktivnosti u igri.</p></div><span className="admin-count-chip">{players.length}{players.length === 50 ? '+' : ''} prikazano</span></div>
    <form className="admin-search-form" onSubmit={(event) => void search(event)}>
      <label htmlFor="player-search">Pretraga po korisničkom imenu</label>
      <div><SearchLg className="ui-icon" aria-hidden="true" /><input id="player-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Unesi korisničko ime" /><button className="button" type="submit">Pretraži</button></div>
    </form>
    {message && <p className="admin-message" role="status">{message}</p>}
    <section className="panel admin-table-panel">
      {players.length === 0 ? <div className="admin-empty"><h2>Nema pronađenih igrača</h2><p>Promeni pojam za pretragu i pokušaj ponovo.</p></div> : <div className="admin-table-scroll"><table className="admin-quiz-table admin-player-table">
        <thead><tr><th>Nalog</th><th>Uloga</th><th>Status</th><th>Grad</th><th>Odigrana pitanja</th><th>Registrovan</th><th></th></tr></thead>
        <tbody>{players.map((player) => <tr key={player.id}>
          <td data-label="Nalog"><div className="player-cell"><span className="player-avatar" aria-hidden="true">{player.nickname.slice(0, 1).toLocaleUpperCase('sr-Latn')}</span><strong>{player.nickname}</strong></div></td>
          <td data-label="Uloga"><span className={`admin-pill ${player.role === 'ADMIN' ? 'admin-pill-admin' : 'admin-pill-player'}`}>{roleLabels[player.role]}</span></td>
          <td data-label="Status"><span className={`admin-pill admin-pill-${player.status.toLowerCase()}`}><i aria-hidden="true" />{statusLabels[player.status]}</span></td>
          <td data-label="Grad">{player.city || <span className="admin-muted">Nije izabran</span>}</td>
          <td data-label="Odigrana pitanja">{player._count.attempts}</td>
          <td data-label="Registrovan">{dateFormat.format(new Date(player.createdAt))}</td>
          <td className="admin-row-action">{player.id === currentAdminId ? <span className="admin-muted">Tvoj nalog</span> : <button className={`admin-action-button ${player.status === 'ACTIVE' ? 'warning' : 'success'}`} type="button" disabled={busyId === player.id} onClick={() => void toggleStatus(player)}>{player.status === 'ACTIVE' ? <UserMinus01 className="ui-icon" aria-hidden="true" /> : <UserCheck01 className="ui-icon" aria-hidden="true" />}{busyId === player.id ? 'Čuvam…' : player.status === 'ACTIVE' ? 'Suspenduj' : 'Aktiviraj'}</button>}</td>
        </tr>)}</tbody>
      </table></div>}
    </section>
  </main>;
}
