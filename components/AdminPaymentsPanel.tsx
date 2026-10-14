'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';

type PaymentStatus = 'pending' | 'success' | 'failed';
type AdminPayment = {
  id: string;
  transactionId: string | null;
  documentId: string;
  ownerEmail: string | null;
  amount: number;
  currency: 'XOF';
  status: PaymentStatus;
  kind: 'creator_unlock' | 'customer_invoice';
  createdAt: string;
  performedAt: string | null;
};
type PaymentResponse = { items: AdminPayment[]; page: number; pageSize: number; total: number; totalPages: number };

const statusNames: Record<PaymentStatus, string> = { pending: 'En attente', success: 'Réussi', failed: 'Échoué' };
const formatMoney = (amount: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', maximumFractionDigits: 0 }).format(amount);
const formatDate = (date: string) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Porto-Novo' }).format(new Date(date));

export function AdminPaymentsPanel() {
  const [status, setStatus] = useState<'all' | PaymentStatus>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PaymentResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setPage(1);
  }, [status, from, to, query]);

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
        const response = await fetch(`/api/admin/payments?${params.toString()}`, { cache: 'no-store', signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'Impossible de charger les paiements.');
        setData(body as PaymentResponse);
      } catch (caught) {
        if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : 'Impossible de joindre le serveur.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [status, from, to, query, page]);

  return <section className="df-admin-panel df-admin-payments">
    <div className="df-admin-panel-head df-admin-payments-head">
      <div><h2>Paiements</h2><p>Transactions et documents liés · dates en heure de Porto-Novo</p></div>
      <span className="df-admin-count">{loading ? '…' : data?.total ?? 0}</span>
    </div>
    <div className="df-admin-payment-filters">
      <label>Recherche transaction ou document<div className="df-admin-search"><Search size={15}/><input aria-label="Rechercher une transaction ou un document" value={query} onChange={event => setQuery(event.target.value)} placeholder="ID de transaction ou document"/></div></label>
      <label>Statut<select aria-label="Filtrer les paiements par statut" value={status} onChange={event => setStatus(event.target.value as 'all' | PaymentStatus)}><option value="all">Tous les statuts</option><option value="pending">En attente</option><option value="success">Réussi</option><option value="failed">Échoué</option></select></label>
      <label>Du<input aria-label="Date de début des paiements" type="date" value={from} onChange={event => setFrom(event.target.value)}/></label>
      <label>Au<input aria-label="Date de fin des paiements" type="date" value={to} onChange={event => setTo(event.target.value)}/></label>
    </div>
    {error && <p role="alert" className="df-admin-table-error">{error}</p>}
    <div className="df-admin-table-wrap" aria-busy={loading}>
      <table className="df-admin-table df-admin-payment-table"><thead><tr><th>Transaction</th><th>Document lié</th><th>Compte</th><th>Nature</th><th>Statut</th><th>Montant</th><th>Date</th></tr></thead>
        <tbody>{data?.items.map(payment => <tr key={payment.id}>
          <td className="df-admin-id-cell">{payment.transactionId || 'Non attribuée'}</td>
          <td className="df-admin-id-cell">{payment.documentId}</td>
          <td>{payment.ownerEmail || 'Compte supprimé'}</td>
          <td>{payment.kind === 'creator_unlock' ? 'Déblocage' : 'Paiement client'}</td>
          <td><span className={`df-admin-payment-status is-${payment.status}`}>{statusNames[payment.status]}</span></td>
          <td>{formatMoney(payment.amount)}</td>
          <td>{formatDate(payment.performedAt || payment.createdAt)}</td>
        </tr>)}</tbody>
      </table>
      {!loading && !error && !data?.items.length && <p className="df-admin-empty">Aucun paiement ne correspond à ces filtres.</p>}
    </div>
    <div className="df-admin-pagination"><span>{data ? `${data.total ? (data.page - 1) * data.pageSize + 1 : 0}–${Math.min(data.page * data.pageSize, data.total)} sur ${data.total}` : 'Chargement…'}</span><div><button className="df-btn df-outline" type="button" disabled={loading || page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}><ChevronLeft size={16}/>Précédent</button><button className="df-btn df-outline" type="button" disabled={loading || !data || page >= data.totalPages} onClick={() => setPage(value => value + 1)}>Suivant<ChevronRight size={16}/></button></div></div>
  </section>;
}
