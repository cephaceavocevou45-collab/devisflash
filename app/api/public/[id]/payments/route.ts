import { NextResponse } from 'next/server';
import { decryptMerchantKeys, verifyKkiapay } from '@/lib/payments';
import { getPublicDocument } from '@/lib/data/access';
import { createCustomerPaymentIntent, findPaymentIntent, getOwnedMerchantKeys, settlePayment } from '@/lib/data/payments';
import { rateLimitResponse } from '@/lib/rate-limit';
import { isAccountSuspended } from '@/lib/data/access';
import { sameOriginError } from '@/lib/security/origin';

export const runtime = 'nodejs';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const originError = sameOriginError(request);
  if (originError) return originError;
  const limited = await rateLimitResponse(request, 'customer-payment-intent', 5);
  if (limited) return limited;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Document public introuvable.' }, { status: 404 });
  // Full-balance policy: ignore all client-provided amount values. The server
  // derives the outstanding balance from the published document and receipts.
  const result = await createCustomerPaymentIntent(id);
  if (result.kind === 'suspended') return NextResponse.json({ error: 'Les paiements de ce document sont temporairement suspendus.' }, { status: 403 });
  if (result.kind === 'missing') return NextResponse.json({ error: 'Document public introuvable.' }, { status: 404 });
  if (result.kind === 'closed') return NextResponse.json({ error: 'Approuvez ce devis avant le règlement.' }, { status: 409 });
  if (result.kind === 'paid') return NextResponse.json({ error: 'Ce document est déjà réglé.' }, { status: 409 });
  if (result.kind === 'pending_conflict') return NextResponse.json({ error: 'Un règlement de ce document est déjà en préparation. Réessayez dans quelques instants.' }, { status: 409 });
  const account = await getOwnedMerchantKeys(result.document.ownerId);
  if (!account) return NextResponse.json({ error: 'L’entreprise n’a pas encore activé le paiement en ligne.' }, { status: 503 });
  try {
    const keys = decryptMerchantKeys(account.encryptedKeys);
    return NextResponse.json({ intentId: result.intent.id, partnerId: result.intent.partnerId, amount: result.intent.amount, currency: 'XOF', publicKey: keys.publicKey, sandbox: keys.sandbox, balance: result.due }, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ error: 'Compte de paiement non disponible.' }, { status: 503 }); }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const originError = sameOriginError(request);
  if (originError) return originError;
  const limited = await rateLimitResponse(request, 'customer-payment-confirm', 10);
  if (limited) return limited;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Document public introuvable.' }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  if (!body || typeof body !== 'object' || typeof body.intentId !== 'string' || typeof body.transactionId !== 'string' || body.transactionId.length < 1 || body.transactionId.length > 150) return NextResponse.json({ error: 'Référence de transaction invalide.' }, { status: 400 });
  const document = await getPublicDocument(id);
  if (!document) return NextResponse.json({ error: 'Document public introuvable.' }, { status: 404 });
  if (await isAccountSuspended(document.ownerId)) return NextResponse.json({ error: 'Les paiements de ce document sont temporairement suspendus.' }, { status: 403 });
  const payment = await findPaymentIntent(body.intentId, document.ownerId, 'customer_invoice');
  if (!payment || payment.documentId !== id) return NextResponse.json({ error: 'Paiement introuvable.' }, { status: 404 });
  if (payment.status === 'success') return NextResponse.json({ ok: true, receiptNumber: payment.receiptNumber });
  const account = await getOwnedMerchantKeys(document.ownerId);
  if (!account) return NextResponse.json({ error: 'Compte marchand indisponible.' }, { status: 503 });
  try {
    const keys = decryptMerchantKeys(account.encryptedKeys);
    const verified = await verifyKkiapay(keys, body.transactionId);
    if (verified.status !== 'SUCCESS' || verified.transactionId !== body.transactionId || verified.amount !== payment.amount || verified.partnerId !== payment.partnerId) return NextResponse.json({ error: 'Le règlement n’a pas été confirmé pour ce document.' }, { status: 402 });
    const settled = await settlePayment(payment.id, body.transactionId, 'success', verified.method, verified.performedAt);
    if (settled === 'conflict') return NextResponse.json({ error: 'Cette transaction a déjà été utilisée.' }, { status: 409 });
    const saved = await findPaymentIntent(payment.id, document.ownerId, 'customer_invoice');
    return NextResponse.json({ ok: true, receiptNumber: saved?.receiptNumber ?? null });
  } catch { return NextResponse.json({ error: 'Vérification impossible auprès de KKiaPay.' }, { status: 502 }); }
}
