import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { processVerifiedKkiapayEvent, verifyKkiapayWebhookSecret } from '../lib/kkiapay-webhook-core.ts';

const intent = {
  id: 'intent-01',
  document_id: 'document-01',
  owner_id: 'owner-01',
  kind: 'creator_unlock',
  amount: 200,
  partner_id: 'partner-01',
};

function createEvent(overrides = {}) {
  return { transactionId: 'transaction-01', partnerId: intent.partner_id, event: 'transaction.success', isPaymentSucces: true, amount: 200, ...overrides };
}

function createVerified(overrides = {}) {
  return { transactionId: 'transaction-01', status: 'SUCCESS', amount: 200, partnerId: intent.partner_id, method: 'MOBILE_MONEY', performedAt: '2026-10-13T10:00:00.000Z', ...overrides };
}

function createActions() {
  const completed = new Map();
  let unlockCount = 0;
  let failureCount = 0;
  return {
    actions: {
      async succeed() {
        if (completed.has('transaction-01')) return 'duplicate';
        completed.set('transaction-01', 'success'); unlockCount++; return 'applied';
      },
      async fail() {
        if (completed.has('transaction-01')) return 'duplicate';
        completed.set('transaction-01', 'failed'); failureCount++; return 'applied';
      },
    },
    get unlockCount() { return unlockCount; },
    get failureCount() { return failureCount; },
  };
}

test('un paiement valide débloque le document après vérification serveur', async () => {
  const state = createActions();
  const result = await processVerifiedKkiapayEvent(createEvent(), intent, createVerified(), state.actions);
  assert.deepEqual(result, { outcome: 'processed' });
  assert.equal(state.unlockCount, 1);
});

test('un webhook répété est journalisable mais ne débloque pas deux fois', async () => {
  const state = createActions();
  const first = await processVerifiedKkiapayEvent(createEvent(), intent, createVerified(), state.actions);
  const duplicate = await processVerifiedKkiapayEvent(createEvent(), intent, createVerified(), state.actions);
  assert.equal(first.outcome, 'processed');
  assert.equal(duplicate.outcome, 'duplicate');
  assert.equal(state.unlockCount, 1);
});

test('un montant incorrect est rejeté sans déblocage', async () => {
  const state = createActions();
  const result = await processVerifiedKkiapayEvent(createEvent({ amount: 199 }), intent, createVerified(), state.actions);
  assert.deepEqual(result, { outcome: 'rejected', reason: 'amount_mismatch' });
  assert.equal(state.unlockCount, 0);
});

test('une transaction échouée est enregistrée comme échec sans débloquer', async () => {
  const state = createActions();
  const event = createEvent({ event: 'transaction.failed', isPaymentSucces: false });
  const result = await processVerifiedKkiapayEvent(event, intent, createVerified({ status: 'FAILED' }), state.actions);
  assert.deepEqual(result, { outcome: 'failed' });
  assert.equal(state.failureCount, 1);
  assert.equal(state.unlockCount, 0);
});

test('le secret webhook accepte le hash configuré et une signature HMAC, et rejette un faux secret', () => {
  const secret = 'test-webhook-secret-2026';
  const rawBody = JSON.stringify(createEvent());
  const hmac = createHmac('sha256', secret).update(rawBody).digest('hex');
  assert.equal(verifyKkiapayWebhookSecret(secret, secret, rawBody), true);
  assert.equal(verifyKkiapayWebhookSecret(`sha256=${hmac}`, secret, rawBody), true);
  assert.equal(verifyKkiapayWebhookSecret('wrong-secret', secret, rawBody), false);
});
