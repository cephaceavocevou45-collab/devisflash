import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  document: undefined as any,
  payments: [] as any[],
  lockCalls: 0,
  mutex: Promise.resolve(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({
  db: {
    transaction: async (callback: (tx: any) => Promise<unknown>) => {
      let release!: () => void;
      const previous = state.mutex;
      state.mutex = new Promise<void>((resolve) => { release = resolve; });
      await previous;
      try { return await callback(makeTransaction()); } finally { release(); }
    },
  },
}));

function makeTransaction() {
  let selectCalls = 0;
  return {
    select: () => {
      const selection = ++selectCalls;
      let locking = false;
      const query: any = {
        from() { return query; },
        where() { return query; },
        limit() { return query; },
        result() {
          if (selection === 1) {
            if (locking) state.lockCalls++;
            return state.document ? [{ ...state.document }] : [];
          }
          if (selection === 2) return [{ suspendedAt: null }];
          if (selection === 3) return state.payments.filter((payment) => payment.status === 'success').map(({ amount }) => ({ amount }));
          return state.payments.filter((payment) => payment.status === 'pending').slice(-1);
        },
        orderBy() { return query; },
        for(mode: string) { if (mode === 'update') locking = true; return query; },
        then(resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) {
          return Promise.resolve(query.result()).then(resolve, reject);
        },
      };
      return query;
    },
    insert: () => ({
      values: (values: any) => ({
        returning: async () => {
          const payment = { ...values, status: 'pending', createdAt: new Date(), receiptNumber: null };
          state.payments.push(payment);
          return [payment];
        },
      }),
    }),
  };
}

import { createCustomerPaymentIntent } from '@/lib/data/payments';
import { documents } from '@/lib/db/schema';
import { drizzle } from 'drizzle-orm/node-postgres';
import { and, eq } from 'drizzle-orm';

const documentId = '44444444-4444-4444-8444-444444444444';

beforeEach(() => {
  vi.clearAllMocks();
  state.lockCalls = 0;
  state.mutex = Promise.resolve();
  state.payments = [];
  state.document = {
    id: documentId,
    ownerId: 'owner-a',
    payload: { type: 'Facture', items: [{ id: 'l1', description: 'Service', quantity: 1, unitPrice: 1200 }], discountPercent: 0, taxPercent: 0, deliveryFee: 0, advancePaid: 0 },
    status: 'En attente',
    isPublic: true,
  };
});

describe('customer full-balance payment intents', () => {
  it('computes the complete outstanding balance without accepting an amount parameter', async () => {
    const result = await createCustomerPaymentIntent(documentId);
    expect(result.kind).toBe('ready');
    if (result.kind === 'ready') expect(result.intent.amount).toBe(1200);
  });

  it('rejects an already paid document', async () => {
    state.document.status = 'Payé';
    const result = await createCustomerPaymentIntent(documentId);
    expect(result.kind).toBe('paid');
  });

  it('serializes simultaneous requests and reuses exactly one pending intent for the document', async () => {
    const [first, second] = await Promise.all([
      createCustomerPaymentIntent(documentId),
      createCustomerPaymentIntent(documentId),
    ]);
    expect(first.kind).toBe('ready');
    expect(second.kind).toBe('ready');
    if (first.kind === 'ready' && second.kind === 'ready') {
      expect(first.intent.id).toBe(second.intent.id);
      expect(first.intent.amount).toBe(1200);
    }
    expect(state.payments).toHaveLength(1);
    expect(state.lockCalls).toBe(2);
  });

  it('generates a PostgreSQL FOR UPDATE lock for the document row', () => {
    const query = drizzle.mock().select().from(documents)
      .where(and(eq(documents.id, documentId), eq(documents.isPublic, true)))
      .limit(1).for('update').toSQL();
    expect(query.sql.toLowerCase()).toContain('for update');
  });
});
