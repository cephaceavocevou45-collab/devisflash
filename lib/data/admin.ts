import 'server-only';
import { and, count, desc, eq, gte, ilike, lt, or, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { documents, documentEntitlements, documentPayments, paymentWebhookEvents, session, user } from '@/lib/db/schema';
import { requireAdmin } from '@/lib/admin-access';
import { isAdminEmail } from '@/lib/admin';
import { writeAdminAudit } from '@/lib/data/admin-audit';
import type { InvoiceDocument } from '@/lib/types';

export type AdminPaymentStatus = 'pending' | 'success' | 'failed';
export type AdminPaymentQuery = {
  page: number;
  pageSize: number;
  status: AdminPaymentStatus | 'all';
  from?: Date;
  toExclusive?: Date;
  query?: string;
};

function adminPaymentFilter(input: AdminPaymentQuery) {
  const conditions = [];
  if (input.status !== 'all') conditions.push(eq(documentPayments.status, input.status));
  if (input.from) conditions.push(gte(documentPayments.createdAt, input.from));
  if (input.toExclusive) conditions.push(lt(documentPayments.createdAt, input.toExclusive));
  if (input.query) {
    const escaped = input.query.replace(/[\\%_]/g, '\\$&');
    const pattern = `%${escaped}%`;
    conditions.push(or(ilike(documentPayments.providerTransactionId, pattern), ilike(documentPayments.partnerId, pattern), sql`${documentPayments.documentId}::text ilike ${pattern}`)!);
  }
  return conditions.length ? and(...conditions) : undefined;
}

export async function getAdminPayments(input: AdminPaymentQuery) {
  await requireAdmin();
  const filter = adminPaymentFilter(input);
  const offset = (input.page - 1) * input.pageSize;
  const [rows, totalRows] = await Promise.all([
    db.select({
      id: documentPayments.id,
      transactionId: documentPayments.providerTransactionId,
      partnerId: documentPayments.partnerId,
      documentId: documentPayments.documentId,
      ownerEmail: user.email,
      amount: documentPayments.amount,
      currency: documentPayments.currency,
      status: documentPayments.status,
      kind: documentPayments.kind,
      createdAt: documentPayments.createdAt,
      performedAt: documentPayments.performedAt,
    }).from(documentPayments)
      .leftJoin(documents, eq(documentPayments.documentId, documents.id))
      .leftJoin(user, eq(documentPayments.ownerId, user.id))
      .where(filter).orderBy(desc(documentPayments.createdAt)).limit(input.pageSize).offset(offset),
    db.select({ value: count() }).from(documentPayments).where(filter),
  ]);
  const total = totalRows[0]?.value ?? 0;
  return { items: rows, page: input.page, pageSize: input.pageSize, total, totalPages: Math.ceil(total / input.pageSize) };
}

export async function getAdminPaymentsForExport(input: AdminPaymentQuery & { ipAddress?: string | null; userAgent?: string | null }) {
  const admin = await requireAdmin();
  const filter = adminPaymentFilter(input);
  return db.transaction(async (tx) => {
    const rows = await tx.select({
      transactionId: documentPayments.providerTransactionId,
      partnerId: documentPayments.partnerId,
      documentId: documentPayments.documentId,
      ownerEmail: user.email,
      status: documentPayments.status,
      kind: documentPayments.kind,
      amount: documentPayments.amount,
      currency: documentPayments.currency,
      createdAt: documentPayments.createdAt,
      performedAt: documentPayments.performedAt,
    }).from(documentPayments)
      .leftJoin(user, eq(documentPayments.ownerId, user.id))
      .where(filter).orderBy(desc(documentPayments.createdAt)).limit(5000);
    const filterSummary = `statut ${input.status}; lignes exportées ${rows.length}`;
    await writeAdminAudit(tx, { adminId: admin.id, action: 'payments_csv_export', target: 'payments', reason: filterSummary, ipAddress: input.ipAddress, userAgent: input.userAgent });
    return rows;
  });
}

export type AdminWebhookQuery = {
  page: number;
  pageSize: number;
  status: string | 'all';
  from?: Date;
  toExclusive?: Date;
  query?: string;
};

export async function getAdminWebhookEvents(input: AdminWebhookQuery) {
  await requireAdmin();
  const conditions = [];
  if (input.status !== 'all') conditions.push(eq(paymentWebhookEvents.processingStatus, input.status));
  if (input.from) conditions.push(gte(paymentWebhookEvents.receivedAt, input.from));
  if (input.toExclusive) conditions.push(lt(paymentWebhookEvents.receivedAt, input.toExclusive));
  if (input.query) {
    const escaped = input.query.replace(/[\\%_]/g, '\\$&');
    conditions.push(ilike(paymentWebhookEvents.transactionId, `%${escaped}%`));
  }
  const filter = conditions.length ? and(...conditions) : undefined;
  const offset = (input.page - 1) * input.pageSize;
  const [rows, totalRows] = await Promise.all([
    db.select({
      id: paymentWebhookEvents.id,
      transactionId: paymentWebhookEvents.transactionId,
      status: paymentWebhookEvents.processingStatus,
      reason: paymentWebhookEvents.failureReason,
      receivedAt: paymentWebhookEvents.receivedAt,
    }).from(paymentWebhookEvents).where(filter)
      .orderBy(desc(paymentWebhookEvents.receivedAt)).limit(input.pageSize).offset(offset),
    db.select({ value: count() }).from(paymentWebhookEvents).where(filter),
  ]);
  const total = totalRows[0]?.value ?? 0;
  return { items: rows, page: input.page, pageSize: input.pageSize, total, totalPages: Math.ceil(total / input.pageSize) };
}

export type AdminUsersQuery = { page: number; pageSize: number; query?: string };

export async function getAdminUsers(input: AdminUsersQuery) {
  const admin = await requireAdmin();
  const conditions = [];
  if (input.query) {
    const escaped = input.query.replace(/[\\%_]/g, '\\$&');
    const pattern = `%${escaped}%`;
    conditions.push(or(ilike(user.email, pattern), ilike(user.name, pattern))!);
  }
  const filter = conditions.length ? and(...conditions) : undefined;
  const offset = (input.page - 1) * input.pageSize;
  const [rows, totalRows] = await Promise.all([
    db.select({
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
      lastSignInAt: sql<Date | null>`(select max(${session.createdAt}) from ${session} where ${session.userId} = ${user.id})`,
      documentCount: sql<number>`(select count(*)::int from ${documents} where ${documents.ownerId} = ${user.id})`,
      suspendedAt: user.suspendedAt,
      suspensionReason: user.suspensionReason,
    }).from(user).where(filter).orderBy(desc(user.createdAt)).limit(input.pageSize).offset(offset),
    db.select({ value: count() }).from(user).where(filter),
  ]);
  const total = totalRows[0]?.value ?? 0;
  return { items: rows.map((row) => ({ ...row, isAdmin: isAdminEmail(row.email), isSelf: row.id === admin.id })), page: input.page, pageSize: input.pageSize, total, totalPages: Math.ceil(total / input.pageSize) };
}

export async function setAdminUserSuspension(input: {
  targetUserId: string;
  suspended: boolean;
  reason: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const admin = await requireAdmin();
  const reason = input.reason.trim();
  if (reason.length < 5 || reason.length > 1000) return { kind: 'invalid_reason' as const };
  if (admin.id === input.targetUserId) return { kind: 'self' as const };

  return db.transaction(async (tx) => {
    const [target] = await tx.select({ id: user.id, email: user.email, suspendedAt: user.suspendedAt })
      .from(user).where(eq(user.id, input.targetUserId)).limit(1).for('update');
    if (!target) return { kind: 'missing' as const };
    if (isAdminEmail(target.email)) return { kind: 'admin' as const };
    if (Boolean(target.suspendedAt) === input.suspended) return { kind: 'unchanged' as const };

    const now = new Date();
    await tx.update(user).set({
      suspendedAt: input.suspended ? now : null,
      suspensionReason: input.suspended ? reason : null,
      updatedAt: now,
    }).where(eq(user.id, target.id));
    if (input.suspended) await tx.delete(session).where(eq(session.userId, target.id));
    await writeAdminAudit(tx, {
      adminId: admin.id,
      action: input.suspended ? 'user_suspended' : 'user_reactivated',
      target: `user:${target.id}`,
      reason,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });
    return { kind: input.suspended ? 'suspended' as const : 'reactivated' as const };
  });
}

export async function getAdminUnlockIntent(paymentId: string) {
  await requireAdmin();
  const [row] = await db.select({ id: documentPayments.id, documentId: documentPayments.documentId, ownerId: documentPayments.ownerId, kind: documentPayments.kind, amount: documentPayments.amount, partnerId: documentPayments.partnerId, status: documentPayments.status, transactionId: documentPayments.providerTransactionId })
    .from(documentPayments).where(eq(documentPayments.id, paymentId)).limit(1);
  return row ?? null;
}

export async function manuallyUnlockPayment(input: {
  paymentId: string;
  transactionId: string;
  amount: number;
  partnerId: string;
  performedAt: string;
  method: string;
  reason: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const admin = await requireAdmin();
  const reason = input.reason.trim();
  if (reason.length < 20 || reason.length > 1000) return { kind: 'invalid_reason' as const };
  try {
    return await db.transaction(async (tx) => {
      const [payment] = await tx.select().from(documentPayments).where(eq(documentPayments.id, input.paymentId)).limit(1).for('update');
      if (!payment || payment.kind !== 'creator_unlock') return { kind: 'missing' as const };

      if (payment.status === 'success' && payment.providerTransactionId === input.transactionId) {
        await writeAdminAudit(tx, { adminId: admin.id, action: 'manual_unlock_duplicate', target: `document:${payment.documentId}`, reason, ipAddress: input.ipAddress, userAgent: input.userAgent });
        return { kind: 'duplicate' as const, documentId: payment.documentId };
      }

      const [used] = await tx.select({ id: documentPayments.id }).from(documentPayments).where(eq(documentPayments.providerTransactionId, input.transactionId)).limit(1);
      if (used && used.id !== payment.id) {
        await writeAdminAudit(tx, { adminId: admin.id, action: 'manual_unlock_rejected', target: `document:${payment.documentId}`, reason: 'Identifiant KKiaPay déjà rattaché à un autre paiement. ' + reason, ipAddress: input.ipAddress, userAgent: input.userAgent });
        return { kind: 'transaction_used' as const };
      }
      if (payment.status !== 'pending' || payment.providerTransactionId || payment.amount !== input.amount || payment.partnerId !== input.partnerId) {
        await writeAdminAudit(tx, { adminId: admin.id, action: 'manual_unlock_rejected', target: `document:${payment.documentId}`, reason: 'Le paiement a changé depuis la vérification KKiaPay. ' + reason, ipAddress: input.ipAddress, userAgent: input.userAgent });
        return { kind: 'changed' as const };
      }

      const [document] = await tx.select().from(documents).where(and(eq(documents.id, payment.documentId), eq(documents.ownerId, payment.ownerId))).limit(1).for('update');
      if (!document) return { kind: 'missing' as const };
      const [existingEntitlement] = await tx.select().from(documentEntitlements).where(eq(documentEntitlements.documentId, payment.documentId)).limit(1);
      if (existingEntitlement && (existingEntitlement.ownerId !== payment.ownerId || existingEntitlement.paymentId !== payment.id)) {
        await writeAdminAudit(tx, { adminId: admin.id, action: 'manual_unlock_rejected', target: `document:${payment.documentId}`, reason: 'Document déjà débloqué par un autre paiement. ' + reason, ipAddress: input.ipAddress, userAgent: input.userAgent });
        return { kind: 'changed' as const };
      }
      const receiptNumber = `DF-${new Date(input.performedAt).getFullYear()}-${payment.id.slice(0, 8).toUpperCase()}`;
      await tx.update(documentPayments).set({ status: 'success', providerTransactionId: input.transactionId, method: input.method, performedAt: new Date(input.performedAt), receiptNumber }).where(and(eq(documentPayments.id, payment.id), eq(documentPayments.status, 'pending')));
      await tx.insert(documentEntitlements).values({ documentId: payment.documentId, ownerId: payment.ownerId, paymentId: payment.id }).onConflictDoNothing();
      const [entitlement] = await tx.select().from(documentEntitlements).where(eq(documentEntitlements.documentId, payment.documentId)).limit(1);
      if (!entitlement || entitlement.ownerId !== payment.ownerId || entitlement.paymentId !== payment.id) throw new Error('Manual unlock entitlement invariant failed.');
      const payload = { ...(document.payload as InvoiceDocument), isPublic: true, status: 'En attente' as const, updatedAt: input.performedAt };
      await tx.update(documents).set({ payload, status: 'En attente', isPublic: true, updatedAt: new Date(input.performedAt) }).where(and(eq(documents.id, document.id), eq(documents.ownerId, payment.ownerId)));
      await writeAdminAudit(tx, { adminId: admin.id, action: 'manual_unlock', target: `document:${payment.documentId}`, reason, ipAddress: input.ipAddress, userAgent: input.userAgent });
      return { kind: 'unlocked' as const, documentId: payment.documentId, receiptNumber };
    });
  } catch (error) {
    if (typeof error === 'object' && error && 'code' in error && error.code === '23505') {
      await db.transaction(async (tx) => writeAdminAudit(tx, { adminId: admin.id, action: 'manual_unlock_rejected', target: `payment:${input.paymentId}`, reason: 'Conflit d’identifiant KKiaPay. ' + reason, ipAddress: input.ipAddress, userAgent: input.userAgent }));
      return { kind: 'transaction_used' as const };
    }
    throw error;
  }
}
