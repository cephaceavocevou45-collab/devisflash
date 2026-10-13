import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { calculate, type InvoiceDocument } from '@/lib/types';
import { decryptMerchantKeys, verifyKkiapay } from '@/lib/payments';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { rateLimitResponse } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = await rateLimitResponse(request, 'customer-payment-intent', 5);
  if (limited) return limited;
  const { id } = await params;
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: 'Paiement indisponible.' }, { status: 503 });
  const { data: document } = await admin.from('documents').select('id,owner_id,payload,is_public,status').eq('id', id).eq('is_public', true).maybeSingle();
  if (!document) return NextResponse.json({ error: 'Document public introuvable.' }, { status: 404 });
  const invoice = document.payload as InvoiceDocument;
  if (invoice.type === 'Reçu' || (invoice.type === 'Devis' && document.status !== 'Approuvé')) return NextResponse.json({ error: 'Approuvez ce devis avant le règlement.' }, { status: 409 });
  const { data: account } = await admin.from('merchant_payment_accounts').select('encrypted_keys').eq('owner_id', document.owner_id).maybeSingle();
  if (!account) return NextResponse.json({ error: 'L’entreprise n’a pas encore activé le paiement en ligne.' }, { status: 503 });
  let keys;
  try { keys = decryptMerchantKeys(account.encrypted_keys); } catch { return NextResponse.json({ error: 'Compte de paiement non disponible.' }, { status: 503 }); }
  const payload = invoice;
  const [payments, pending] = await Promise.all([
    admin.from('document_payments').select('amount').eq('document_id', id).eq('kind', 'customer_invoice').eq('status', 'success'),
    admin.from('document_payments').select('id,partner_id,amount').eq('document_id', id).eq('kind', 'customer_invoice').eq('status', 'pending').gte('created_at', new Date(Date.now() - 20 * 60 * 1000).toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const due = Math.max(0, Math.ceil(calculate(payload).balance - (payments.data || []).reduce((sum, payment) => sum + payment.amount, 0)));
  if (!due) return NextResponse.json({ error: 'Ce document est déjà réglé.' }, { status: 409 });
  const body = await request.json().catch(() => ({}));
  const amount = typeof body.amount === 'number' && Number.isInteger(body.amount) ? Math.min(due, body.amount) : due;
  if (amount < 1) return NextResponse.json({ error: 'Montant invalide.' }, { status: 400 });
  let intent = pending.data;
  if (!intent || intent.amount !== amount) {
    const created = { id: randomUUID(), partner_id: randomUUID(), amount };
    const { error } = await admin.from('document_payments').insert({ ...created, document_id: id, owner_id: document.owner_id, kind: 'customer_invoice' });
    if (error) return NextResponse.json({ error: 'Impossible de préparer le règlement.' }, { status: 500 });
    intent = created;
  }
  return NextResponse.json({ intentId: intent.id, partnerId: intent.partner_id, amount, currency: 'XOF', publicKey: keys.publicKey, sandbox: keys.sandbox, balance: due });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = await rateLimitResponse(request, 'customer-payment-confirm', 10);
  if (limited) return limited;
  const { id } = await params;
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: 'Paiement indisponible.' }, { status: 503 });
  const body = await request.json().catch(() => ({}));
  if (typeof body.intentId !== 'string' || typeof body.transactionId !== 'string' || body.transactionId.length > 150) return NextResponse.json({ error: 'Référence de transaction invalide.' }, { status: 400 });
  const { data: payment } = await admin.from('document_payments').select('*').eq('id', body.intentId).eq('document_id', id).eq('kind', 'customer_invoice').maybeSingle();
  if (!payment) return NextResponse.json({ error: 'Paiement introuvable.' }, { status: 404 });
  if (payment.status === 'success') return NextResponse.json({ ok: true, receiptNumber: payment.receipt_number });
  const { data: account } = await admin.from('merchant_payment_accounts').select('encrypted_keys').eq('owner_id', payment.owner_id).maybeSingle();
  if (!account) return NextResponse.json({ error: 'Compte marchand indisponible.' }, { status: 503 });
  try {
    const keys = decryptMerchantKeys(account.encrypted_keys);
    const verified = await verifyKkiapay(keys, body.transactionId);
    if (verified.status !== 'SUCCESS' || verified.amount !== payment.amount || verified.partnerId !== payment.partner_id) return NextResponse.json({ error: 'Le règlement n’a pas été confirmé pour ce document.' }, { status: 402 });
    const receiptNumber = `REC-${new Date(verified.performedAt).getFullYear()}-${payment.id.slice(0, 8).toUpperCase()}`;
    const { data: saved, error } = await admin.from('document_payments').update({ status: 'success', provider_transaction_id: body.transactionId, method: verified.method, performed_at: verified.performedAt, receipt_number: receiptNumber }).eq('id', payment.id).eq('status', 'pending').select('id').maybeSingle();
    if (error || !saved) return NextResponse.json({ error: 'Cette transaction a déjà été utilisée.' }, { status: 409 });
    const { data: document } = await admin.from('documents').select('payload').eq('id', id).maybeSingle();
    const payload = document?.payload as InvoiceDocument | undefined;
    const successful = await admin.from('document_payments').select('amount').eq('document_id', id).eq('kind', 'customer_invoice').eq('status', 'success');
    if (payload && (successful.data || []).reduce((sum, item) => sum + item.amount, 0) >= calculate(payload).balance) {
      const next = { ...payload, status: 'Payé' as const, updatedAt: verified.performedAt };
      await admin.from('documents').update({ payload: next, status: 'Payé', updated_at: verified.performedAt }).eq('id', id);
    }
    return NextResponse.json({ ok: true, receiptNumber });
  } catch {
    return NextResponse.json({ error: 'Vérification impossible auprès de KKiaPay.' }, { status: 502 });
  }
}
