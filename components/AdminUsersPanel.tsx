'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, Users } from 'lucide-react';

type AdminUser = { id: string; name: string; email: string; createdAt: string; lastSignInAt: string | null; documentCount: number; suspendedAt: string | null; suspensionReason: string | null; isAdmin: boolean; isSelf: boolean };
type UserResponse = { items: AdminUser[]; page: number; pageSize: number; total: number; totalPages: number };
const formatDate = (date: string | null) => date ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'Africa/Porto-Novo' }).format(new Date(date)) : 'Jamais';
function userLoadError(kind: unknown, fallback: unknown) {
  if (kind === 'migration_missing') return 'La base ne contient pas encore le schéma requis. Appliquez les migrations avec npm run db:migrate.';
  if (kind === 'database_unavailable') return 'La base de données est injoignable. Vérifiez son démarrage et la configuration de connexion.';
  if (kind === 'internal_error') return 'Une erreur interne empêche le chargement. Réessayez ; si le problème persiste, consultez les journaux serveur.';
  return typeof fallback === 'string' ? fallback : 'Impossible de charger les utilisateurs.';
}

export function AdminUsersPanel() {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<UserResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [target, setTarget] = useState<AdminUser | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => setPage(1), [query]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true); setError('');
      const params = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (query.trim()) params.set('q', query.trim());
      try {
        const response = await fetch(`/api/admin/users?${params}`, { cache: 'no-store', signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(userLoadError(body.kind, body.error));
        setData(body as UserResponse);
      } catch (caught) {
        if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : 'Impossible de joindre le serveur.');
      } finally { if (!controller.signal.aborted) setLoading(false); }
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, page, revision]);

  async function changeSuspension() {
    if (!target || reason.trim().length < 5) return;
    setSaving(true); setError('');
    try {
      const response = await fetch(`/api/admin/users/${encodeURIComponent(target.id)}/suspension`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ suspended: !target.suspendedAt, reason: reason.trim() }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Action impossible.');
      setTarget(null); setReason(''); setRevision(value => value + 1);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Action impossible.'); }
    finally { setSaving(false); }
  }

  return <section className="df-admin-panel df-admin-users-panel">
    <div className="df-admin-panel-head"><div><h2>Utilisateurs</h2><p>Recherche cote serveur - documents par compte</p></div><span className="df-admin-count">{loading ? '...' : data?.total ?? 0}</span></div>
    <div className="df-admin-user-search"><label htmlFor="admin-user-search">Rechercher par nom ou e-mail</label><div className="df-admin-search"><Search size={15}/><input id="admin-user-search" aria-label="Rechercher un utilisateur" value={query} onChange={event => setQuery(event.target.value)} placeholder="Nom ou adresse e-mail"/></div></div>
    {error && <p role="alert" className="df-admin-table-error">{error}</p>}
    <div className="df-admin-table-wrap" aria-busy={loading}>
      <table className="df-admin-table df-admin-user-table"><thead><tr><th>Utilisateur</th><th>Inscription</th><th>Connexion</th><th>Documents</th><th>Compte</th><th>Action</th></tr></thead>
        <tbody>{data?.items.map(account => <tr key={account.id}>
          <td><b>{account.name || 'Sans nom'}</b><small>{account.email}</small>{account.suspendedAt && <small role="status">Motif : {account.suspensionReason}</small>}</td>
          <td>{formatDate(account.createdAt)}</td><td>{formatDate(account.lastSignInAt)}</td>
          <td><span className="df-admin-count"><Users size={12}/>{account.documentCount}</span></td>
          <td><span className={`df-admin-status ${account.suspendedAt ? 'is-failed' : 'is-success'}`}>{account.suspendedAt ? 'Suspendu' : 'Actif'}</span></td>
          <td><button className="df-btn df-outline" type="button" disabled={account.isAdmin || account.isSelf} title={account.isAdmin ? 'Compte administrateur protégé' : account.isSelf ? 'Votre compte ne peut pas être modifié ici' : undefined} onClick={() => { setTarget(account); setReason(''); }}>{account.suspendedAt ? 'Reactiver' : 'Suspendre'}</button></td>
        </tr>)}</tbody>
      </table>
      {!loading && !error && !data?.items.length && <p className="df-admin-empty">Aucun utilisateur ne correspond a cette recherche.</p>}
    </div>
    <div className="df-admin-pagination"><span>{data ? `${data.total ? (data.page - 1) * data.pageSize + 1 : 0}-${Math.min(data.page * data.pageSize, data.total)} sur ${data.total}` : 'Chargement...'}</span><div><button className="df-btn df-outline" type="button" disabled={loading || page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}><ChevronLeft size={16}/>Precedent</button><button className="df-btn df-outline" type="button" disabled={loading || !data || page >= data.totalPages} onClick={() => setPage(value => value + 1)}>Suivant<ChevronRight size={16}/></button></div></div>
    {target && <div className="df-admin-dialog-backdrop"><section role="dialog" aria-modal="true" aria-labelledby="admin-suspension-title" className="df-admin-panel df-admin-action-dialog">
      <h3 id="admin-suspension-title">{target.suspendedAt ? 'Reactiver ce compte ?' : 'Suspendre ce compte ?'}</h3>
      <p>{target.name} - {target.email}. {target.suspendedAt ? 'La personne pourra se reconnecter.' : 'Toutes ses sessions seront revoquees et ses paiements bloques.'}</p>
      <label htmlFor="suspension-reason">Motif obligatoire</label><textarea id="suspension-reason" value={reason} maxLength={1000} onChange={event => setReason(event.target.value)} rows={4}/>
      <div className="df-admin-pagination"><button className="df-btn df-outline" type="button" onClick={() => setTarget(null)}>Annuler</button><button className="df-btn df-primary" type="button" disabled={saving || reason.trim().length < 5} onClick={changeSuspension}>{saving ? 'En cours...' : 'Confirmer'}</button></div>
    </section></div>}
  </section>;
}
