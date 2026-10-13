import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { paymentWebhookEvents } from '@/lib/db/schema';
import { findPaymentIntentByPartner, getOwnedMerchantKeys, settlePayment, type PaymentIntent } from '@/lib/data/payments';
import { decryptMerchantKeys, getPlatformMerchant, verifyKkiapay } from '@/lib/payments';
import { rateLimitResponse } from '@/lib/rate-limit';
import { processVerifiedKkiapayEvent, verifyKkiapayWebhookSecret, type KkiapayWebhookEvent, type WebhookPaymentIntent } from '@/lib/kkiapay-webhook-core';

export const runtime = 'nodejs';
const MAX_BODY_BYTES = 64 * 1024;
type ProcessingStatus = 'processed' | 'duplicate' | 'failed' | 'rejected' | 'retry' | 'unmatched';

async function logEvent(input: { paymentId?: string | null; transactionId?: string | null; partnerId?: string | null; eventType: string; signatureValid: boolean; processingStatus: ProcessingStatus; failureReason?: string | null; processedAt?: Date | null }) {
  await db.insert(paymentWebhookEvents).values({
    paymentId: input.paymentId || null,
    transactionId: input.transactionId || null,
    partnerId: input.partnerId || null,
    eventType: input.eventType.slice(0, 80),
    signatureValid: input.signatureValid,
    processingStatus: input.processingStatus,
    failureReason: input.failureReason?.slice(0, 160) || null,
    processedAt: input.processedAt || null,
  });
}

function safeText(value: unknown, max = 160) { return typeof value === 'string' ? value.slice(0, max) : null; }

export async function POST(request: Request) {
  const limited = await rateLimitResponse(request, 'kkiapay-webhook', 120);
  if (limited) return limited;
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_BODY_BYTES) {
    try { await logEvent({ eventType: 'oversized_payload', signatureValid: false, processingStatus: 'rejected', failureReason: 'payload_too_large' }); } catch {}
    return NextResponse.json({ error: 'Payload too large.' }, { status: 413 });
  }
  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    try { await logEvent({ eventType: 'oversized_payload', signatureValid: false, processingStatus: 'rejected', failureReason: 'payload_too_large' }); } catch {}
    return NextResponse.json({ error: 'Payload too large.' }, { status: 413 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid payload');
    body = parsed as Record<string, unknown>;
  } catch {
    try { await logEvent({ eventType: 'invalid_payload', signatureValid: false, processingStatus: 'rejected', failureReason: 'invalid_json' }); }
    catch { return NextResponse.json({ error: 'Event log unavailable.' }, { status: 503 }); }
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const transactionId = safeText(body.transactionId);
  const partnerId = safeText(body.partnerId);
  const eventType = safeText(body.event, 80) || 'unknown';
  const event: KkiapayWebhookEvent | null = transactionId && partnerId && typeof body.amount === 'number' && typeof body.isPaymentSucces === 'boolean'
    ? { transactionId, partnerId, event: eventType, isPaymentSucces: body.isPaymentSucces, amount: body.amount, method: safeText(body.method, 40) || undefined, performedAt: safeText(body.performedAt, 80) || undefined }
    : null;
  if (!event) {
    try { await logEvent({ transactionId, partnerId, eventType, signatureValid: false, processingStatus: 'rejected', failureReason: 'invalid_event_fields' }); }
    catch { return NextResponse.json({ error: 'Event log unavailable.' }, { status: 503 }); }
    return NextResponse.json({ error: 'Missing or invalid event fields.' }, { status: 400 });
  }

  let intent: PaymentIntent | null;
  try { intent = await findPaymentIntentByPartner(event.partnerId); }
  catch { return NextResponse.json({ error: 'Payment lookup unavailable.' }, { status: 503 }); }
  let keys;
  let expectedWebhookSecret: string | undefined;
  if (intent?.kind === 'creator_unlock') {
    keys = getPlatformMerchant();
    expectedWebhookSecret = keys?.webhookSecret;
  } else if (intent?.kind === 'customer_invoice') {
    try {
      const account = await getOwnedMerchantKeys(intent.ownerId);
      keys = account?.encryptedKeys ? decryptMerchantKeys(account.encryptedKeys) : null;
      expectedWebhookSecret = keys?.webhookSecret;
    } catch { keys = null; }
  } else {
    const valid = verifyKkiapayWebhookSecret(request.headers.get('x-kkiapay-secret'), process.env.KKIAPAY_WEBHOOK_SECRET, rawBody);
    try { await logEvent({ transactionId, partnerId, eventType, signatureValid: valid, processingStatus: 'unmatched', failureReason: 'payment_intent_not_found' }); }
    catch { return NextResponse.json({ error: 'Event log unavailable.' }, { status: 503 }); }
    return valid ? NextResponse.json({ ok: true, ignored: true }) : NextResponse.json({ error: 'Invalid webhook secret.' }, { status: 401 });
  }

  const signatureValid = verifyKkiapayWebhookSecret(request.headers.get('x-kkiapay-secret'), expectedWebhookSecret, rawBody);
  if (!signatureValid) {
    try { await logEvent({ paymentId: intent.id, transactionId, partnerId, eventType, signatureValid: false, processingStatus: 'rejected', failureReason: expectedWebhookSecret ? 'invalid_signature' : 'webhook_secret_not_configured' }); }
    catch { return NextResponse.json({ error: 'Event log unavailable.' }, { status: 503 }); }
    return NextResponse.json({ error: 'Invalid webhook secret.' }, { status: 401 });
  }
  if (!keys) {
    try { await logEvent({ paymentId: intent.id, transactionId, partnerId, eventType, signatureValid: true, processingStatus: 'retry', failureReason: 'merchant_keys_unavailable' }); }
    catch { return NextResponse.json({ error: 'Event log unavailable.' }, { status: 503 }); }
    return NextResponse.json({ error: 'Merchant verification is not configured.' }, { status: 503 });
  }

  let verified;
  try { verified = await verifyKkiapay(keys, event.transactionId); }
  catch {
    try { await logEvent({ paymentId: intent.id, transactionId, partnerId, eventType, signatureValid: true, processingStatus: 'retry', failureReason: 'transaction_verification_unavailable' }); }
    catch { return NextResponse.json({ error: 'Event log unavailable.' }, { status: 503 }); }
    return NextResponse.json({ error: 'Transaction verification unavailable.' }, { status: 503 });
  }

  const webhookIntent: WebhookPaymentIntent = { id: intent.id, document_id: intent.documentId, owner_id: intent.ownerId, kind: intent.kind, amount: intent.amount, partner_id: intent.partnerId };
  try {
    const outcome = await processVerifiedKkiapayEvent(event, webhookIntent, verified, {
      succeed: async () => settlePayment(intent.id, event.transactionId, 'success', verified.method, verified.performedAt),
      fail: async () => settlePayment(intent.id, event.transactionId, 'failed', verified.method, verified.performedAt),
    });
    try { await logEvent({ paymentId: intent.id, transactionId, partnerId, eventType, signatureValid: true, processingStatus: outcome.outcome, failureReason: outcome.reason, processedAt: new Date() }); }
    catch { return NextResponse.json({ error: 'Event log unavailable.' }, { status: 503 }); }
    if (outcome.outcome === 'retry') return NextResponse.json({ error: 'Transaction is not final yet; retry delivery.' }, { status: 503 });
    return NextResponse.json({ ok: true, outcome: outcome.outcome, reason: outcome.reason });
  } catch {
    try { await logEvent({ paymentId: intent.id, transactionId, partnerId, eventType, signatureValid: true, processingStatus: 'retry', failureReason: 'payment_processing_failed' }); }
    catch { return NextResponse.json({ error: 'Event log unavailable.' }, { status: 503 }); }
    return NextResponse.json({ error: 'Payment processing will be retried.' }, { status: 503 });
  }
}
