import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, gte } from 'drizzle-orm';
import { db } from '@/lib/db';
import { documentEntitlements, documentPayments, documents, merchantPaymentAccounts, user } from '@/lib/db/schema';
import { calculate, type InvoiceDocument } from '@/lib/types';
import { ownedPaymentScope } from './authz';

export type PaymentIntent = typeof documentPayments.$inferSelect;

export async function getOwnedMerchantKeys(ownerId: string) {
  const [row] = await db.select({ encryptedKeys: merchantPaymentAccounts.encryptedKeys, sandbox: merchantPaymentAccounts.sandbox })
    .from(merchantPaymentAccounts).where(eq(merchantPaymentAccounts.ownerId, ownerId)).limit(1);
  return row ?? null;
}

export async function createPaymentIntent(input: { id: string; partnerId: string; documentId: string; ownerId: string; kind: 'creator_unlock' | 'customer_invoice'; amount: number }) {
  const [row] = await db.insert(documentPayments).values({ id: input.id, partnerId: input.partnerId, documentId: input.documentId, ownerId: input.ownerId, kind: input.kind, amount: input.amount })
    .returning();
  return row;
}

export async function findPaymentIntent(id: string, ownerId?: string, kind?: PaymentIntent['kind']) {
  const [row] = await db.select().from(documentPayments).where(ownerId ? ownedPaymentScope(id, ownerId, kind) : and(eq(documentPayments.id, id), ...(kind ? [eq(documentPayments.kind, kind)] : []))).limit(1);
  return row ?? null;
}

export async function findPaymentIntentByPartner(partnerId: string) {
  const [row] = await db.select().from(documentPayments).where(eq(documentPayments.partnerId, partnerId)).limit(1);
  return row ?? null;
}

export async function latestPendingIntent(documentId: string, ownerId: string, kind: PaymentIntent['kind'], since: Date) {
  const [row] = await db.select().from(documentPayments).where(and(eq(documentPayments.documentId, documentId), eq(documentPayments.ownerId, ownerId), eq(documentPayments.kind, kind), eq(documentPayments.status, 'pending'), gte(documentPayments.createdAt, since))).orderBy(desc(documentPayments.createdAt)).limit(1);
  return row ?? null;
}

export async function sumSuccessfulCustomerPayments(documentId: string) {
  const rows = await db.select({ amount: documentPayments.amount }).from(documentPayments)
    .where(and(eq(documentPayments.documentId, documentId), eq(documentPayments.kind, 'customer_invoice'), eq(documentPayments.status, 'success')));
  return rows.reduce((sum, row) => sum + row.amount, 0);
}

export async function createCustomerPaymentIntent(documentId: string) {
  return db.transaction(async (tx) => {
    // Serializes intent creation and settlement against the same public document.
    const [row] = await tx.select({ id: documents.id, ownerId: documents.ownerId, payload: documents.payload, status: documents.status, isPublic: documents.isPublic })
      .from(documents).where(and(eq(documents.id, documentId), eq(documents.isPublic, true))).limit(1).for('update');
    if (!row) return { kind: 'missing' as const };
    const [owner] = await tx.select({ suspendedAt: user.suspendedAt }).from(user).where(eq(user.id, row.ownerId)).limit(1);
    if (owner?.suspendedAt) return { kind: 'suspended' as const };
    const invoice = row.payload as InvoiceDocument;
    if (invoice.type === 'Reçu' || (invoice.type === 'Devis' && row.status !== 'Approuvé')) return { kind: 'closed' as const };
    if (row.status === 'Payé') return { kind: 'paid' as const };
    const paidRows = await tx.select({ amount: documentPayments.amount }).from(documentPayments)
      .where(and(eq(documentPayments.documentId, documentId), eq(documentPayments.kind, 'customer_invoice'), eq(documentPayments.status, 'success')));
    const amountPaid = paidRows.reduce((sum, payment) => sum + payment.amount, 0);
    const due = Math.max(0, Math.ceil(calculate(invoice).balance - amountPaid));
    if (due < 1) return { kind: 'paid' as const };
    const pending = await tx.select().from(documentPayments)
      .where(and(eq(documentPayments.documentId, documentId), eq(documentPayments.ownerId, row.ownerId), eq(documentPayments.kind, 'customer_invoice'), eq(documentPayments.status, 'pending'), gte(documentPayments.createdAt, new Date(Date.now() - 20 * 60 * 1000))))
      .orderBy(desc(documentPayments.createdAt)).limit(1);
    if (pending[0]) return pending[0].amount === due
      ? { kind: 'ready' as const, document: row, intent: pending[0], due }
      : { kind: 'pending_conflict' as const };
    const [intent] = await tx.insert(documentPayments).values({ id: randomUUID(), partnerId: randomUUID(), documentId, ownerId: row.ownerId, kind: 'customer_invoice', amount: due }).returning();
    return { kind: 'ready' as const, document: row, intent, due };
  });
}

export class PaymentConflictError extends Error {}

/** Settle only an intent verified against KKiaPay. The payment, entitlement and document transition commit together. */
export async function settlePayment(intentId: string, transactionId: string, outcome: 'success' | 'failed', method: string, performedAt: string) {
  try {
    return await db.transaction(async (tx) => {
      const [intent] = await tx.select().from(documentPayments).where(eq(documentPayments.id, intentId)).limit(1).for('update');
      if (!intent) return 'conflict' as const;
      if (intent.status === outcome && intent.providerTransactionId === transactionId) return 'duplicate' as const;
      if (intent.status !== 'pending' || intent.providerTransactionId) return 'conflict' as const;
      let document: typeof documents.$inferSelect | undefined;
      if (outcome === 'success') {
        [document] = await tx.select().from(documents).where(and(eq(documents.id, intent.documentId), eq(documents.ownerId, intent.ownerId))).limit(1).for('update');
        if (!document) throw new PaymentConflictError('Payment document no longer exists.');
      }
      const receiptNumber = outcome === 'success'
        ? intent.kind === 'creator_unlock'
          ? `DF-${new Date(performedAt).getFullYear()}-${intent.id.slice(0, 8).toUpperCase()}`
          : `REC-${new Date(performedAt).getFullYear()}-${intent.id.slice(0, 8).toUpperCase()}`
        : null;
      const [updated] = await tx.update(documentPayments).set({ status: outcome, providerTransactionId: transactionId, method, performedAt: new Date(performedAt), receiptNumber })
        .where(and(eq(documentPayments.id, intent.id), eq(documentPayments.status, 'pending'))).returning({ id: documentPayments.id });
      if (!updated) return 'conflict' as const;
      if (outcome === 'failed') return 'applied' as const;
      if (intent.kind === 'creator_unlock') {
        const [existing] = await tx.select().from(documentEntitlements).where(eq(documentEntitlements.documentId, intent.documentId)).limit(1);
        if (existing && (existing.ownerId !== intent.ownerId || existing.paymentId !== intent.id)) throw new PaymentConflictError('Document entitlement already belongs to another payment.');
        if (!existing) await tx.insert(documentEntitlements).values({ documentId: intent.documentId, ownerId: intent.ownerId, paymentId: intent.id }).onConflictDoNothing();
        const [check] = await tx.select().from(documentEntitlements).where(eq(documentEntitlements.documentId, intent.documentId)).limit(1);
        if (!check || check.ownerId !== intent.ownerId || check.paymentId !== intent.id) throw new PaymentConflictError('Document entitlement conflict.');
        const payload = { ...(document!.payload as InvoiceDocument), isPublic: true, status: 'En attente' as const, updatedAt: performedAt };
        await tx.update(documents).set({ payload, status: 'En attente', isPublic: true, updatedAt: new Date(performedAt) })
          .where(and(eq(documents.id, intent.documentId), eq(documents.ownerId, intent.ownerId)));
      } else {
        const invoice = document!.payload as InvoiceDocument;
        const paidRows = await tx.select({ amount: documentPayments.amount }).from(documentPayments)
          .where(and(eq(documentPayments.documentId, intent.documentId), eq(documentPayments.kind, 'customer_invoice'), eq(documentPayments.status, 'success')));
        const paidTotal = paidRows.reduce((sum, row) => sum + row.amount, 0);
        if (paidTotal >= calculate(invoice).balance) {
          const payload = { ...invoice, status: 'Payé' as const, updatedAt: performedAt };
          await tx.update(documents).set({ payload, status: 'Payé', updatedAt: new Date(performedAt) })
            .where(and(eq(documents.id, intent.documentId), eq(documents.ownerId, intent.ownerId), eq(documents.isPublic, true)));
        }
      }
      return 'applied' as const;
    });
  } catch (error) {
    if (error instanceof PaymentConflictError) return 'conflict' as const;
    if (typeof error === 'object' && error && 'code' in error && error.code === '23505') return 'conflict' as const;
    throw error;
  }
}
