import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export type KkiapayWebhookEvent = {
  transactionId: string;
  partnerId: string;
  event: string;
  isPaymentSucces?: boolean;
  amount: number;
  method?: string;
  performedAt?: string;
};

export type VerifiedKkiapayTransaction = {
  transactionId: string;
  status: string;
  amount: number;
  partnerId: string;
  method: string;
  performedAt: string;
};

export type WebhookPaymentIntent = {
  id: string;
  document_id: string;
  owner_id: string;
  kind: 'creator_unlock' | 'customer_invoice';
  amount: number;
  partner_id: string;
};

export type WebhookActionResult = 'applied' | 'duplicate' | 'conflict';
export type WebhookOutcome = 'processed' | 'duplicate' | 'failed' | 'rejected' | 'retry';

function constantTimeEqual(left: string, right: string) {
  const leftDigest = createHash('sha256').update(left, 'utf8').digest();
  const rightDigest = createHash('sha256').update(right, 'utf8').digest();
  return timingSafeEqual(leftDigest, rightDigest);
}

/** KKiaPay documents x-kkiapay-secret as the dashboard hash secret. Also accept HMAC-SHA256 for signature deployments. */
export function verifyKkiapayWebhookSecret(received: string | null, expected: string | undefined, rawBody: string) {
  if (!received || !expected || expected.length < 16) return false;
  const provided = received.trim();
  const expectedHmac = createHmac('sha256', expected).update(rawBody, 'utf8').digest('hex');
  const hmacValue = provided.replace(/^sha256=/i, '').toLowerCase();
  return constantTimeEqual(provided, expected) || constantTimeEqual(hmacValue, expectedHmac);
}

export async function processVerifiedKkiapayEvent(
  event: KkiapayWebhookEvent,
  intent: WebhookPaymentIntent,
  verified: VerifiedKkiapayTransaction,
  actions: {
    succeed: () => Promise<WebhookActionResult>;
    fail: () => Promise<WebhookActionResult>;
  },
): Promise<{ outcome: WebhookOutcome; reason?: string }> {
  if (event.partnerId !== intent.partner_id || verified.partnerId !== intent.partner_id) return { outcome: 'rejected', reason: 'partner_mismatch' };
  if (verified.transactionId !== event.transactionId) return { outcome: 'rejected', reason: 'transaction_mismatch' };
  if (!Number.isInteger(intent.amount) || event.amount !== intent.amount || verified.amount !== intent.amount) return { outcome: 'rejected', reason: 'amount_mismatch' };

  const verifiedStatus = verified.status.toUpperCase();
  if (event.event === 'transaction.success' && event.isPaymentSucces === true && verifiedStatus === 'SUCCESS') {
    const result = await actions.succeed();
    if (result === 'conflict') return { outcome: 'rejected', reason: 'payment_conflict' };
    return { outcome: result === 'duplicate' ? 'duplicate' : 'processed' };
  }
  if (event.event === 'transaction.failed' && event.isPaymentSucces === false && verifiedStatus === 'FAILED') {
    const result = await actions.fail();
    if (result === 'conflict') return { outcome: 'rejected', reason: 'payment_conflict' };
    return { outcome: result === 'duplicate' ? 'duplicate' : 'failed' };
  }
  if (verifiedStatus !== 'SUCCESS' && verifiedStatus !== 'FAILED') return { outcome: 'retry', reason: 'transaction_not_final' };
  return { outcome: 'rejected', reason: 'event_status_mismatch' };
}
