import { NextResponse } from 'next/server';
import { calculate, type InvoiceDocument } from '@/lib/types';
import { decryptMerchantKeys, getPlatformMerchant, verifyKkiapay } from '@/lib/payments';
import { rateLimitResponse } from '@/lib/rate-limit';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { processVerifiedKkiapayEvent, verifyKkiapayWebhookSecret, type KkiapayWebhookEvent, type WebhookPaymentIntent } from '@/lib/kkiapay-webhook-core';

export const runtime = 'nodejs';
const MAX_BODY_BYTES = 64 * 1024;

type EventLog = {
  payment_id?: string | null;
  transaction_id?: string | null;
  partner_id?: string | null;
  event_type: string;
  signature_valid: boolean;
  processing_status: 'processed' | 'duplicate' | 'failed' | 'rejected' | 'retry' | 'unmatched';
  failure_reason?: string | null;
  processed_at?: string | null;
};

async function writeEventLog(admin: NonNullable<ReturnType<typeof getSupabaseAdmin>>, row: EventLog) {
  const { error } = await admin.from('payment_webhook_events').insert(row);
  if (error) throw new Error('Unable to persist webhook event log.');
}

function safeText(value: unknown, max = 160) {
  return typeof value === 'string' ? value.slice(0, max) : null;
}

export async function POST(request: Request) {
  const limited = await rateLimitResponse(request, 'kkiapay-webhook', 120);
  if (limited) return limited;
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: 'Webhook storage unavailable.' }, { status: 503 });
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_BODY_BYTES) return NextResponse.json({ error: 'Payload too large.' }, { status: 413 });
  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) return NextResponse.json({ error: 'Payload too large.' }, { status: 413 });

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid payload');
    body = parsed as Record<string, unknown>;
  } catch {
    try { await writeEventLog(admin, { event_type: 'invalid_payload', signature_valid: false, processing_status: 'rejected', failure_reason: 'invalid_json' }); }
    catch { return NextResponse.json({ error: 'Event log unavailable.' }, { status: 503 }); }
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const transactionId = safeText(body.transactionId);
  const partnerId = safeText(body.partnerId);
  const eventType = safeText(body.event, 80) || 'unknown';
  const event: KkiapayWebhookEvent | null = transactionId && partnerId && typeof body.amount === 'number'
    && typeof body.isPaymentSucces === 'boolean'
    ? { transactionId, partnerId, event: eventType, isPaymentSucces: body.isPaymentSucces, amount: body.amount,
        method: safeText(body.method, 40) || undefined, performedAt: safeText(body.performedAt, 80) || undefined }
    : null;

  if (!event) {
    try { await writeEventLog(admin, { transaction_id: transactionId, partner_id: partnerId, event_type: eventType, signature_valid: false, processing_status: 'rejected', failure_reason: 'invalid_event_fields' }); }
    catch { return NextResponse.json({ error: 'Event log unavailable.' }, { status: 503 }); }
    return NextResponse.json({ error: 'Missing or invalid event fields.' }, { status: 400 });
  }

  const { data: rawIntent, error: intentError } = await admin.from('document_payments').select('id,document_id,owner_id,kind,amount,partner_id,status,provider_transaction_id').eq('partner_id', event.partnerId).maybeSingle();
  if (intentError) return NextResponse.json({ error: 'Payment lookup unavailable.' }, { status: 503 });
  const intent = rawIntent as (WebhookPaymentIntent & { status: string; provider_transaction_id: string | null }) | null;

  let keys;
  let expectedWebhookSecret: string | undefined;
  if (intent?.kind === 'creator_unlock') {
    keys = getPlatformMerchant();
    expectedWebhookSecret = keys?.webhookSecret;
  } else if (intent?.kind === 'customer_invoice') {
    const { data: account, error } = await admin.from('merchant_payment_accounts').select('encrypted_keys').eq('owner_id', intent.owner_id).maybeSingle();
    if (error) return NextResponse.json({ error: 'Merchant account lookup unavailable.' }, { status: 503 });
    try {
      keys = account?.encrypted_keys ? decryptMerchantKeys(account.encrypted_keys) : null;
      expectedWebhookSecret = keys?.webhookSecret;
    } catch { keys = null; }
  } else {
    // No payment intent can be linked. Only acknowledge if the platform's configured webhook secret matches.
    const platformSecret = process.env.KKIAPAY_WEBHOOK_SECRET;
    const valid = verifyKkiapayWebhookSecret(request.headers.get('x-kkiapay-secret'), platformSecret, rawBody);
    try { await writeEventLog(admin, { transaction_id: event.transactionId, partner_id: event.partnerId, event_type: event.event, signature_valid: valid, processing_status: 'unmatched', failure_reason: 'payment_intent_not_found' }); }
    catch { return NextResponse.json({ error: 'Event log unavailable.' }, { status: 503 }); }
    return valid ? NextResponse.json({ ok: true, ignored: true }) : NextResponse.json({ error: 'Invalid webhook secret.' }, { status: 401 });
  }

  const signatureValid = verifyKkiapayWebhookSecret(request.headers.get('x-kkiapay-secret'), expectedWebhookSecret, rawBody);
  if (!signatureValid) {
    try { await writeEventLog(admin, { payment_id: intent.id, transaction_id: event.transactionId, partner_id: event.partnerId, event_type: event.event, signature_valid: false, processing_status: 'rejected', failure_reason: expectedWebhookSecret ? 'invalid_signature' : 'webhook_secret_not_configured' }); }
    catch { return NextResponse.json({ error: 'Event log unavailable.' }, { status: 503 }); }
    return NextResponse.json({ error: 'Invalid webhook secret.' }, { status: 401 });
  }
  if (!keys) {
    try { await writeEventLog(admin, { payment_id: intent.id, transaction_id: event.transactionId, partner_id: event.partnerId, event_type: event.event, signature_valid: true, processing_status: 'retry', failure_reason: 'merchant_keys_unavailable' }); }
    catch { return NextResponse.json({ error: 'Event log unavailable.' }, { status: 503 }); }
    return NextResponse.json({ error: 'Merchant verification is not configured.' }, { status: 503 });
  }

  let verified;
  try { verified = await verifyKkiapay(keys, event.transactionId); }
  catch {
    try { await writeEventLog(admin, { payment_id: intent.id, transaction_id: event.transactionId, partner_id: event.partnerId, event_type: event.event, signature_valid: true, processing_status: 'retry', failure_reason: 'transaction_verification_unavailable' }); }
    catch { return NextResponse.json({ error: 'Event log unavailable.' }, { status: 503 }); }
    return NextResponse.json({ error: 'Transaction verification unavailable.' }, { status: 503 });
  }

  let outcome: Awaited<ReturnType<typeof processVerifiedKkiapayEvent>>;
  try {
    outcome = await processVerifiedKkiapayEvent(event, intent, verified, {
      succeed: async () => {
        const transition = await transitionPayment(admin, intent, event.transactionId, 'success', verified.method, verified.performedAt);
        if (transition === 'conflict') return 'conflict';
        if (intent.kind === 'creator_unlock') {
          const { data: existing, error: entitlementError } = await admin.from('document_entitlements').select('payment_id').eq('document_id', intent.document_id).maybeSingle();
          if (entitlementError) throw new Error('Entitlement lookup failed.');
          if (existing && existing.payment_id !== intent.id) return 'conflict';
          if (!existing) {
            const { error } = await admin.from('document_entitlements').insert({ document_id: intent.document_id, owner_id: intent.owner_id, payment_id: intent.id });
            if (error && error.code !== '23505') throw new Error('Entitlement grant failed.');
            const { data: check } = await admin.from('document_entitlements').select('payment_id').eq('document_id', intent.document_id).maybeSingle();
            if (!check || check.payment_id !== intent.id) return 'conflict';
          }
          const { data: document, error: documentError } = await admin.from('documents').select('payload').eq('id', intent.document_id).eq('owner_id', intent.owner_id).maybeSingle();
          if (documentError || !document) throw new Error('Document lookup failed.');
          const payload = { ...(document.payload as Record<string, unknown>), isPublic: true, status: 'En attente', updatedAt: verified.performedAt };
          const { error } = await admin.from('documents').update({ payload, status: 'En attente', is_public: true, updated_at: verified.performedAt }).eq('id', intent.document_id).eq('owner_id', intent.owner_id);
          if (error) throw new Error('Document publishing failed.');
        } else {
          const { data: document, error: documentError } = await admin.from('documents').select('payload').eq('id', intent.document_id).maybeSingle();
          if (documentError || !document) throw new Error('Document lookup failed.');
          const payload = document.payload as InvoiceDocument;
          const { data: payments, error: paymentsError } = await admin.from('document_payments').select('amount').eq('document_id', intent.document_id).eq('kind', 'customer_invoice').eq('status', 'success');
          if (paymentsError) throw new Error('Payment aggregation failed.');
          if ((payments || []).reduce((sum, payment) => sum + payment.amount, 0) >= calculate(payload).balance) {
            const next = { ...payload, status: 'Payé' as const, updatedAt: verified.performedAt };
            const { error } = await admin.from('documents').update({ payload: next, status: 'Payé', updated_at: verified.performedAt }).eq('id', intent.document_id);
            if (error) throw new Error('Document status update failed.');
          }
        }
        return transition;
      },
      fail: () => transitionPayment(admin, intent, event.transactionId, 'failed', verified.method, verified.performedAt),
    });
  } catch {
    try { await writeEventLog(admin, { payment_id: intent.id, transaction_id: event.transactionId, partner_id: event.partnerId, event_type: event.event, signature_valid: true, processing_status: 'retry', failure_reason: 'payment_processing_failed' }); }
    catch { return NextResponse.json({ error: 'Event log unavailable.' }, { status: 503 }); }
    return NextResponse.json({ error: 'Payment processing will be retried.' }, { status: 503 });
  }

  try {
    await writeEventLog(admin, { payment_id: intent.id, transaction_id: event.transactionId, partner_id: event.partnerId, event_type: event.event, signature_valid: true, processing_status: outcome.outcome, failure_reason: outcome.reason, processed_at: new Date().toISOString() });
  } catch { return NextResponse.json({ error: 'Event log unavailable.' }, { status: 503 }); }
  if (outcome.outcome === 'retry') return NextResponse.json({ error: 'Transaction is not final yet; retry delivery.' }, { status: 503 });
  return NextResponse.json({ ok: true, outcome: outcome.outcome, reason: outcome.reason });
}

async function transitionPayment(
  admin: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  intent: WebhookPaymentIntent & { status: string; provider_transaction_id: string | null },
  transactionId: string,
  newStatus: 'success' | 'failed',
  method: string,
  performedAt: string,
): Promise<'applied' | 'duplicate' | 'conflict'> {
  const receiptNumber = newStatus === 'success'
    ? intent.kind === 'creator_unlock' ? `DF-${transactionId}` : `REC-${new Date(performedAt).getFullYear()}-${intent.id.slice(0, 8).toUpperCase()}`
    : null;
  const { data, error } = await admin.from('document_payments').update({
    status: newStatus,
    provider_transaction_id: transactionId,
    method,
    performed_at: performedAt,
    receipt_number: receiptNumber,
  }).eq('id', intent.id).eq('status', 'pending').select('id').maybeSingle();
  if (error) return error.code === '23505' ? 'conflict' : Promise.reject(new Error('Payment state update failed.'));
  if (data) return 'applied';

  const { data: current, error: readError } = await admin.from('document_payments').select('status,provider_transaction_id').eq('id', intent.id).maybeSingle();
  if (readError) throw new Error('Payment state lookup failed.');
  if (current?.provider_transaction_id === transactionId && current.status === newStatus) return 'duplicate';
  return 'conflict';
}
