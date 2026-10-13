'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, Clipboard, Download, LoaderCircle, MessageCircle, ReceiptText } from 'lucide-react';
import { calculate, InvoiceDocument } from '@/lib/types';
import { InvoicePaper } from './InvoicePaper';
import { KkiapayPayButton } from './KkiapayPayButton';

type Receipt = { receipt_number: string; amount: number; currency: string; method: string | null; performed_at: string | null };
type Checkout = { intentId: string; partnerId: string; amount: number; publicKey: string; sandbox: boolean };
function receiptDate(value: string | null) { if (!value) return 'Paiement confirmé'; const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Paiement confirmé' : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(date); }
export function PublicDocument({ id }: { id: string }) {
  const [doc, setDoc] = useState<InvoiceDocument | null>(null);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const ref = useRef<HTMLElement>(null);
  const url = typeof window === 'undefined' ? undefined : `${window.location.origin}/devis/${id}`;

  async function refresh() {
    const response = await fetch(`/api/public/${id}`, { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Document introuvable.');
    setDoc(data.document); setReceipts(data.receipts || []);
  }
  useEffect(() => { let active = true; fetch(`/api/public/${id}`, { cache: 'no-store' }).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Document introuvable.'); if (active) { setDoc(data.document); setReceipts(data.receipts || []); } }).catch(error => { if (active) setMessage(error instanceof Error ? error.message : 'Document indisponible.'); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [id]);
  async function download() {
    if (!ref.current) return; setBusy(true);
    try { const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]); const canvas = await html2canvas(ref.current, { scale: 2, backgroundColor: '#fff', useCORS: true }); const pdf = new jsPDF('p', 'mm', 'a4'); const width = 190; const height = canvas.height * width / canvas.width; const image = canvas.toDataURL('image/jpeg', .94); let y = 0; while (y < height) { if (y) pdf.addPage(); pdf.addImage(image, 'JPEG', 10, 10 - y, width, height); y += 277; } pdf.save(`${doc?.type}-${id.slice(0, 8)}.pdf`); }
    catch { setMessage('Le téléchargement du PDF a échoué. Réessayez.'); } finally { setBusy(false); }
  }
  async function approve() { if (!doc) return; setBusy(true); try { const response = await fetch(`/api/public/${id}`, { method: 'POST' }); const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Approbation impossible.'); setDoc({ ...doc, status: 'Approuvé' }); setMessage('Votre approbation a été transmise.'); } catch (error) { setMessage(error instanceof Error ? error.message : 'Approbation impossible.'); } finally { setBusy(false); } }
  async function startPayment() { setBusy(true); setMessage(''); try { const response = await fetch(`/api/public/${id}/payments`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Paiement indisponible.'); setCheckout(data); } catch (error) { setMessage(error instanceof Error ? error.message : 'Paiement indisponible.'); } finally { setBusy(false); } }
  async function confirmPayment(transactionId: string) { if (!checkout) return; setBusy(true); try { const response = await fetch(`/api/public/${id}/payments`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ intentId: checkout.intentId, transactionId }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Paiement non confirmé.'); setCheckout(null); await refresh(); setMessage(`Paiement vérifié. Reçu ${data.receiptNumber} disponible ci-dessous.`); } catch (error) { setMessage(error instanceof Error ? error.message : 'Vérification du paiement impossible.'); } finally { setBusy(false); } }
  if (loading) return <main className="df-wrap py-24 text-center"><LoaderCircle className="mx-auto animate-spin text-indigo-600"/><p className="mt-3 text-xs text-slate-500">Chargement du document…</p></main>;
  if (!doc) return <main className="df-wrap py-24 text-center"><h1 className="text-xl font-bold">Document indisponible</h1><p className="mt-2 text-xs text-slate-500">{message}</p></main>;
  const ownerPhone = doc.business.phone.replace(/\D/g, '');
  const wa = `https://wa.me/${ownerPhone}?text=${encodeURIComponent(`Bonjour ${doc.business.name}, j’ai une question au sujet du ${doc.type.toLowerCase()} ${doc.id.slice(0, 8)}.`)}`;
  const paidAmount = receipts.reduce((sum, receipt) => sum + receipt.amount, 0);
  const balance = Math.max(0, Math.ceil(calculate(doc).balance - paidAmount));
  return <main className="mx-auto w-[min(780px,94%)] py-7"><div className="mb-4 flex items-center justify-between"><span className="df-brand"><span className="df-brand-icon">↗</span><span>devis<em>flash</em></span></span><span className="text-[9px] font-extrabold tracking-widest text-slate-400">DOCUMENT SÉCURISÉ</span></div><div className="rounded-xl border border-slate-200 bg-white p-3 shadow-soft sm:p-7"><InvoicePaper ref={ref} document={doc} qrUrl={url}/><div className="mt-4 grid gap-2 sm:grid-cols-2"><button onClick={download} disabled={busy} className="df-btn df-outline"><Download size={14}/>{busy ? 'Préparation…' : 'Télécharger le PDF'}</button>{doc.type === 'Devis' && doc.status !== 'Approuvé' && <button onClick={approve} disabled={busy} className="df-btn df-primary"><Check size={14}/>Approuver le devis</button>}<button onClick={async () => { try { await navigator.clipboard.writeText(location.href); setMessage('Lien public copié.'); } catch { window.prompt('Copiez ce lien public', location.href); } }} className="df-btn df-outline"><Clipboard size={14}/>Copier le lien public</button>{ownerPhone && <a href={wa} target="_blank" rel="noreferrer" className="df-btn df-outline"><MessageCircle size={14}/>Contacter l’entreprise</a>}</div>
    {(doc.type !== 'Reçu' && (doc.type !== 'Devis' || doc.status === 'Approuvé')) && balance > 0 && !checkout && <div className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50 p-4"><div className="flex items-center justify-between gap-3"><div><b className="text-sm text-emerald-950">{doc.type === 'Devis' ? 'Régler ce devis approuvé' : 'Régler ce document'}</b><p className="mt-1 text-xs text-emerald-800">Solde restant : {new Intl.NumberFormat('fr-FR').format(balance)} FCFA</p></div><button type="button" onClick={startPayment} disabled={busy} className="df-btn bg-emerald-600 text-white hover:bg-emerald-700">{busy ? 'Préparation…' : 'Payer par Mobile Money'}</button></div></div>}
    {checkout && <div className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50 p-4"><p className="mb-3 text-center text-xs text-emerald-900">Paiement sécurisé de {new Intl.NumberFormat('fr-FR').format(checkout.amount)} FCFA à {doc.business.name}</p><KkiapayPayButton amount={checkout.amount} publicKey={checkout.publicKey} partnerId={checkout.partnerId} sandbox={checkout.sandbox} onSuccess={confirmPayment} disabled={busy} className="df-btn w-full bg-emerald-600 text-white">Payer par Mobile Money</KkiapayPayButton></div>}
    {!!receipts.length && <section className="mt-5 rounded-xl border border-slate-200"><header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3"><ReceiptText size={15} className="text-emerald-700"/><h2 className="text-sm font-bold">Reçus de paiement vérifiés</h2></header><div className="divide-y divide-slate-100">{receipts.map(receipt=><article key={receipt.receipt_number} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"><div><b className="block text-slate-800">{receipt.receipt_number}</b><small className="text-slate-500">{receiptDate(receipt.performed_at)} · {receipt.method || 'Mobile Money'}</small></div><b className="text-emerald-700">{new Intl.NumberFormat('fr-FR').format(receipt.amount)} {receipt.currency}</b></article>)}</div></section>}
    {message && <p role="status" className="mt-3 rounded-lg bg-slate-50 p-3 text-center text-[10px] text-slate-700">{message}</p>}</div><footer className="py-5 text-center text-[9px] text-slate-400">Généré par <b className="text-indigo-600">DEVISFLASH</b> · Développé par AVOCEVOU M. Cephace</footer></main>;
}
