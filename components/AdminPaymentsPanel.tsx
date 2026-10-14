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
  const [revision, setRevision] = useState(0);
  const [manualTarget, setManualTarget] = useState<AdminPayment | null>(null);
  const [manualTransactionId, setManualTransactionId] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [manualSaving, setManualSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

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
  }, [status, from, to, query, page, revision]);

  async function submitManualUnlock() {
    if (!manualTarget || manualReason.trim().length < 20 || !manualTransactionId.trim()) return;
    setManualSaving(true); setError('');
    try {
      const response = await fetch('/api/admin/payments/manual-unlock', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentId: manualTarget.id, transactionId: manualTransactionId.trim(), reason: manualReason.trim() }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Deblocage impossible.');
      setManualTarget(null); setManualTransactionId(''); setManualReason(''); setRevision(value => value + 1);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Deblocage impossible.'); }
    finally { setManualSaving(false); }
  }

  async function exportCsv() {
    setExporting(true); setError('');
    const params = new URLSearchParams({ status });
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (query.trim()) params.set('q', query.trim());
    try {
      const response = await fetch(`/api/admin/payments/export?${params}`, { method: 'POST' });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || 'Export impossible.');
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a'); link.href = url; link.download = 'devisflash-paiements.csv'; link.click(); URL.revokeObjectURL(url);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Export impossible.'); }
    finally { setExporting(false); }
  }

  return <section className="df-admin-panel df-admin-payments">
    <div className="df-admin-panel-head df-admin-payments-head">
      <div><h2>Paiements</h2><p>Transactions et documents liés · dates en heure de Porto-Novo</p></div>
      <span className="df-admin-count">{loading ? '…' : data?.total ?? 0}</span>
    </div>
    <div className="df-admin-payment-filters">
      <button className="df-btn df-outline" type="button" disabled={exporting} onClick={exportCsv}>{exporting ? 'Export...' : 'Exporter CSV (max. 5 000)'}</button>
      <label>Recherche transaction ou document<div className="df-admin-search"><Search size={15}/><input aria-label="Rechercher une transaction ou un document" value={query} onChange={event => setQuery(event.target.value)} placeholder="ID de transaction ou document"/></div></label>
      <label>Statut<select aria-label="Filtrer les paiements par statut" value={status} onChange={event => setStatus(event.target.value as 'all' | PaymentStatus)}><option value="all">Tous les statuts</option><option value="pending">En attente</option><option value="success">Réussi</option><option value="failed">Échoué</option></select></label>
      <label>Du<input aria-label="Date de début des paiements" type="date" value={from} onChange={event => setFrom(event.target.value)}/></label>
      <label>Au<input aria-label="Date de fin des paiements" type="date" value={to} onChange={event => setTo(event.target.value)}/></label>
    </div>
    {error && <p role="alert" className="df-admin-table-error">{error}</p>}
    <div className="df-admin-table-wrap" aria-busy={loading}>
      <table className="df-admin-table df-admin-payment-table"><thead><tr><th>Transaction</th><th>Document</th><th>Compte</th><th>Nature</th><th>Statut</th><th>Montant</th><th>Date</th><th>Action</th></tr></thead>
        <tbody>{data?.items.map(payment => <tr key={payment.id}>
          <td className="df-admin-id-cell">{payment.transactionId || 'Non attribuée'}</td>
          <td className="df-admin-id-cell">{payment.documentId}</td>
          <td>{payment.ownerEmail || 'Compte supprimé'}</td>
          <td>{payment.kind === 'creator_unlock' ? 'Déblocage' : 'Paiement client'}</td>
          <td><span className={`df-admin-payment-status is-${payment.status}`}>{statusNames[payment.status]}</span></td>
          <td>{formatMoney(payment.amount)}</td>
          <td>{formatDate(payment.performedAt || payment.createdAt)}</td>
          <td>{payment.kind === 'creator_unlock' && payment.status === 'pending' && <button className="df-btn df-outline" type="button" onClick={() => { setManualTarget(payment); setManualTransactionId(''); setManualReason(''); }}>Deblocage manuel</button>}</td>
        </tr>)}</tbody>
      </table>
      {!loading && !error && !data?.items.length && <p className="df-admin-empty">Aucun paiement ne correspond à ces filtres.</p>}
    </div>
    <div className="df-admin-pagination"><span>{data ? `${data.total ? (data.page - 1) * data.pageSize + 1 : 0}–${Math.min(data.page * data.pageSize, data.total)} sur ${data.total}` : 'Chargement…'}</span><div><button className="df-btn df-outline" type="button" disabled={loading || page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}><ChevronLeft size={16}/>Précédent</button><button className="df-btn df-outline" type="button" disabled={loading || !data || page >= data.totalPages} onClick={() => setPage(value => value + 1)}>Suivant<ChevronRight size={16}/></button></div></div>
    {manualTarget && <div className="df-admin-dialog-backdrop"><form className="df-admin-panel df-admin-action-dialog" role="dialog" aria-modal="true" aria-labelledby="manual-unlock-title" onSubmit={event => { event.preventDefault(); void submitManualUnlock(); }}>
      <h3 id="manual-unlock-title">Confirmer le deblocage manuel</h3>
      <p>Le serveur verifiera cette transaction aupres de KKiaPay. Le document {manualTarget.documentId} sera publie uniquement si le montant de {formatMoney(manualTarget.amount)} et la reference concordent.</p>
      <label htmlFor="manual-transaction-id">Identifiant de transaction KKiaPay</label><input id="manual-transaction-id" value={manualTransactionId} maxLength={150} required onChange={event => setManualTransactionId(event.target.value)} />
      <label htmlFor="manual-unlock-reason">Motif obligatoire (20 caracteres minimum)</label><textarea id="manual-unlock-reason" value={manualReason} maxLength={1000} minLength={20} required rows={4} onChange={event => setManualReason(event.target.value)} />
      <div className="df-admin-pagination"><button className="df-btn df-outline" type="button" onClick={() => setManualTarget(null)}>Annuler</button><button className="df-btn df-primary" type="submit" disabled={manualSaving || manualReason.trim().length < 20 || !manualTransactionId.trim()}>{manualSaving ? 'Verification KKiaPay...' : 'Confirmer et verifier'}</button></div>
    </form></div>}
  </section>;
}
