'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';

type WebhookStatus = 'processed' | 'duplicate' | 'failed' | 'rejected' | 'retry' | 'unmatched';
type WebhookEvent = { id: string; transactionId: string | null; status: WebhookStatus; reason: string | null; receivedAt: string };
type WebhookResponse = { items: WebhookEvent[]; page: number; pageSize: number; total: number; totalPages: number };

const statusNames: Record<WebhookStatus, string> = { processed: 'Reçu et traité', duplicate: 'Rejoué', failed: 'Échec', rejected: 'Rejeté', retry: 'À réessayer', unmatched: 'Sans paiement lié' };
const formatDate = (date: string) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Porto-Novo' }).format(new Date(date));

export function AdminWebhookPanel() {
  const [status, setStatus] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<WebhookResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => setPage(1), [status, from, to, query]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError('');
      const params = new URLSearchParams({ page: String(page), pageSize: '20', status });
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      if (query.trim()) params.set('q', query.trim());
      try {
        const response = await fetch(`/api/admin/webhooks?${params.toString()}`, { cache: 'no-store', signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'Impossible de charger le journal.');
        setData(body as WebhookResponse);
      } catch (caught) {
        if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : 'Impossible de joindre le serveur.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [status, from, to, query, page]);

  return <section className="df-admin-panel df-admin-webhooks">
    <div className="df-admin-panel-head"><div><h2>Journal des webhooks KKiaPay</h2><p>Identifiant de transaction, état de traitement, motif et date</p></div><span className="df-admin-count">{loading ? '…' : data?.total ?? 0}</span></div>
    <div className="df-admin-payment-filters">
      <label>Recherche par transaction<div className="df-admin-search"><Search size={15}/><input aria-label="Rechercher un webhook par transaction" value={query} onChange={event => setQuery(event.target.value)} placeholder="ID de transaction"/></div></label>
      <label>Statut<select aria-label="Filtrer les webhooks par statut" value={status} onChange={event => setStatus(event.target.value)}><option value="all">Tous les statuts</option><option value="processed">Reçu et traité</option><option value="duplicate">Rejoué</option><option value="rejected">Rejeté</option><option value="failed">Échec</option><option value="retry">À réessayer</option><option value="unmatched">Sans paiement lié</option></select></label>
      <label>Du<input aria-label="Date de début des webhooks" type="date" value={from} onChange={event => setFrom(event.target.value)}/></label>
      <label>Au<input aria-label="Date de fin des webhooks" type="date" value={to} onChange={event => setTo(event.target.value)}/></label>
    </div>
    {error && <p role="alert" className="df-admin-table-error">{error}</p>}
    <div className="df-admin-table-wrap" aria-busy={loading}>
      <table className="df-admin-table df-admin-webhook-table"><thead><tr><th>Transaction</th><th>État</th><th>Motif</th><th>Reçu le</th></tr></thead>
        <tbody>{data?.items.map(event => <tr key={event.id}>
          <td className="df-admin-id-cell">{event.transactionId || 'Non attribuée'}</td>
          <td><span className={`df-admin-payment-status is-${event.status === 'processed' ? 'success' : event.status === 'rejected' || event.status === 'failed' ? 'failed' : 'pending'}`}>{statusNames[event.status]}</span></td>
          <td className="df-admin-webhook-reason">{event.reason || '—'}</td>
          <td>{formatDate(event.receivedAt)}</td>
        </tr>)}</tbody>
      </table>
      {!loading && !error && !data?.items.length && <p className="df-admin-empty">Aucun événement ne correspond à ces filtres.</p>}
    </div>
    <div className="df-admin-pagination"><span>{data ? `${data.total ? (data.page - 1) * data.pageSize + 1 : 0}–${Math.min(data.page * data.pageSize, data.total)} sur ${data.total}` : 'Chargement…'}</span><div><button className="df-btn df-outline" type="button" disabled={loading || page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}><ChevronLeft size={16}/>Précédent</button><button className="df-btn df-outline" type="button" disabled={loading || !data || page >= data.totalPages} onClick={() => setPage(value => value + 1)}>Suivant<ChevronRight size={16}/></button></div></div>
  </section>;
}
