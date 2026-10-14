'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, Users } from 'lucide-react';

type AdminUser = { id: string; name: string; email: string; createdAt: string; lastSignInAt: string | null; documentCount: number };
type UserResponse = { items: AdminUser[]; page: number; pageSize: number; total: number; totalPages: number };
const formatDate = (date: string | null) => date ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'Africa/Porto-Novo' }).format(new Date(date)) : 'Jamais';

export function AdminUsersPanel() {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<UserResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => setPage(1), [query]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError('');
      const params = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (query.trim()) params.set('q', query.trim());
      try {
        const response = await fetch(`/api/admin/users?${params.toString()}`, { cache: 'no-store', signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'Impossible de charger les utilisateurs.');
        setData(body as UserResponse);
      } catch (caught) {
        if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : 'Impossible de joindre le serveur.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, page]);

  return <section className="df-admin-panel df-admin-users-panel">
    <div className="df-admin-panel-head"><div><h2>Utilisateurs</h2><p>Recherche côté serveur · documents par compte</p></div><span className="df-admin-count">{loading ? '…' : data?.total ?? 0}</span></div>
    <div className="df-admin-user-search"><label htmlFor="admin-user-search">Rechercher par nom ou e-mail</label><div className="df-admin-search"><Search size={15}/><input id="admin-user-search" aria-label="Rechercher un utilisateur" value={query} onChange={event => setQuery(event.target.value)} placeholder="Nom ou adresse e-mail"/></div></div>
    {error && <p role="alert" className="df-admin-table-error">{error}</p>}
    <div className="df-admin-table-wrap" aria-busy={loading}>
      <table className="df-admin-table df-admin-user-table"><thead><tr><th>Utilisateur</th><th>Inscription</th><th>Dernière connexion</th><th>Documents</th></tr></thead>
        <tbody>{data?.items.map(account => <tr key={account.id}>
          <td><b>{account.name || 'Sans nom'}</b><small>{account.email}</small></td>
          <td>{formatDate(account.createdAt)}</td>
          <td>{formatDate(account.lastSignInAt)}</td>
          <td><span className="df-admin-count"><Users size={12}/>{account.documentCount}</span></td>
        </tr>)}</tbody>
      </table>
      {!loading && !error && !data?.items.length && <p className="df-admin-empty">Aucun utilisateur ne correspond à cette recherche.</p>}
    </div>
    <div className="df-admin-pagination"><span>{data ? `${data.total ? (data.page - 1) * data.pageSize + 1 : 0}–${Math.min(data.page * data.pageSize, data.total)} sur ${data.total}` : 'Chargement…'}</span><div><button className="df-btn df-outline" type="button" disabled={loading || page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}><ChevronLeft size={16}/>Précédent</button><button className="df-btn df-outline" type="button" disabled={loading || !data || page >= data.totalPages} onClick={() => setPage(value => value + 1)}>Suivant<ChevronRight size={16}/></button></div></div>
  </section>;
}
