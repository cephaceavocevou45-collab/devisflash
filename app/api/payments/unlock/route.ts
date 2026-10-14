import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth-session';
import { getOwnedDocument, getOwnedPaymentReceipt, hasDocumentEntitlement, isAccountSuspended, isTermsAccepted } from '@/lib/data/access';
import { createPaymentIntent, findPaymentIntent, latestPendingIntent, settlePayment } from '@/lib/data/payments';
import { configuredDocumentPrice, getPlatformMerchant, verifyKkiapay } from '@/lib/payments';
import { rateLimitResponse } from '@/lib/rate-limit';
import { TERMS_VERSION } from '@/lib/legal';
import { sameOriginError } from '@/lib/security/origin';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const originError = sameOriginError(request);
  if (originError) return originError;
  const session = await getAuthSession();
  if (!session?.user) return NextResponse.json({ error: 'Connectez-vous pour acheter un export.' }, { status: 401 });
  if (await isAccountSuspended(session.user.id)) return NextResponse.json({ error: 'Votre compte est suspendu. Contactez l’administration.' }, { status: 403 });
  if (!session.user.emailVerified) return NextResponse.json({ error: 'Confirmez votre adresse e-mail pour continuer.' }, { status: 403 });
  const limited = await rateLimitResponse(request, 'creator-payment-intent', 5);
  if (limited) return limited;
  const price = configuredDocumentPrice();
  const merchant = getPlatformMerchant();
  if (!price || !merchant) return NextResponse.json({ error: 'Le paiement DEVISFLASH n’est pas encore configuré. Contactez le support.' }, { status: 503 });
  const parsed = await request.json().catch(() => ({}));
  const body = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  const id = body.id;
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Document invalide.' }, { status: 400 });
  const document = await getOwnedDocument(id, session.user.id);
  if (!document || document.isPublic) return NextResponse.json({ error: 'Enregistrez d’abord votre brouillon dans votre compte.' }, { status: 404 });
  if (!await isTermsAccepted(session.user.id, TERMS_VERSION)) return NextResponse.json({ error: 'Veuillez accepter les conditions générales avant votre premier paiement.', code: 'TERMS_ACCEPTANCE_REQUIRED' }, { status: 428 });
  const entitlement = await hasDocumentEntitlement(id, session.user.id);
  if (entitlement) {
    const receiptNumber = await getOwnedPaymentReceipt(entitlement.paymentId, session.user.id);
    return NextResponse.json({ unlocked: true, documentId: id, receiptNumber });
  }
  const existing = await latestPendingIntent(id, session.user.id, 'creator_unlock', new Date(Date.now() - 20 * 60 * 1000));
  const intent = existing?.amount === price ? existing : await createPaymentIntent({ id: randomUUID(), partnerId: randomUUID(), documentId: id, ownerId: session.user.id, kind: 'creator_unlock', amount: price });
  return NextResponse.json({ unlocked: false, documentId: id, intentId: intent.id, partnerId: intent.partnerId, amount: intent.amount, currency: 'XOF', publicKey: merchant.publicKey, sandbox: merchant.sandbox }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function PUT(request: Request) {
  const originError = sameOriginError(request);
  if (originError) return originError;
  const session = await getAuthSession();
  if (!session?.user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
  if (await isAccountSuspended(session.user.id)) return NextResponse.json({ error: 'Votre compte est suspendu. Contactez l’administration.' }, { status: 403 });
  const limited = await rateLimitResponse(request, 'creator-payment-confirm', 10);
  if (limited) return limited;
  const merchant = getPlatformMerchant();
  if (!merchant) return NextResponse.json({ error: 'Paiement non configuré.' }, { status: 503 });
  const parsed = await request.json().catch(() => ({}));
  const body = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  if (typeof body.intentId !== 'string' || typeof body.transactionId !== 'string' || body.transactionId.length < 1 || body.transactionId.length > 150) return NextResponse.json({ error: 'Référence de transaction invalide.' }, { status: 400 });
  const payment = await findPaymentIntent(body.intentId, session.user.id, 'creator_unlock');
  if (!payment) return NextResponse.json({ error: 'Paiement introuvable.' }, { status: 404 });
  const document = await getOwnedDocument(payment.documentId, session.user.id);
  if (!document) return NextResponse.json({ error: 'Document introuvable.' }, { status: 404 });
  const entitlement = await hasDocumentEntitlement(payment.documentId, session.user.id);
  if (entitlement) return NextResponse.json({ ok: true, documentId: payment.documentId, receiptNumber: payment.receiptNumber });
  try {
    const verified = await verifyKkiapay(merchant, body.transactionId);
    if (verified.status !== 'SUCCESS' || verified.transactionId !== body.transactionId || verified.amount !== payment.amount || verified.partnerId !== payment.partnerId) return NextResponse.json({ error: 'Le prestataire n’a pas confirmé ce paiement pour ce document.' }, { status: 402 });
    const result = await settlePayment(payment.id, body.transactionId, 'success', verified.method, verified.performedAt);
    if (result === 'conflict') return NextResponse.json({ error: 'Cette transaction a déjà été utilisée ou ne peut pas être attribuée.' }, { status: 409 });
    const settled = await findPaymentIntent(payment.id, session.user.id, 'creator_unlock');
    return NextResponse.json({ ok: true, documentId: payment.documentId, receiptNumber: settled?.receiptNumber ?? null });
  } catch { return NextResponse.json({ error: 'Vérification impossible auprès de KKiaPay. Aucun accès n’a été débloqué.' }, { status: 502 }); }
}
