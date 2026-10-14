import 'server-only';
import { and, count, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { documents, documentEntitlements, documentPayments, legalAcceptances, merchantPaymentAccounts, session, user } from '@/lib/db/schema';
import type { InvoiceDocument } from '@/lib/types';
import { requireAdmin } from '@/lib/admin-access';
import { getAdminPeriodStarts } from '@/lib/admin-periods';
import { calculatePaymentSuccessRate } from '@/lib/admin-metrics';
import { makeDraftPayload, ownedDocumentScope } from './authz';

export type AppUser = { id: string; email: string; name: string; emailVerified: boolean };

export async function listOwnedDocuments(ownerId: string) {
  return db.select().from(documents).where(eq(documents.ownerId, ownerId)).orderBy(desc(documents.updatedAt));
}

export async function getOwnedDocument(id: string, ownerId: string) {
  const [row] = await db.select().from(documents).where(ownedDocumentScope(id, ownerId)).limit(1);
  return row ?? null;
}

export async function saveDraft(ownerId: string, input: InvoiceDocument) {
  if (await isAccountSuspended(ownerId)) return { kind: 'suspended' as const };
  const existing = await getOwnedDocument(input.id, ownerId);
  if (existing?.isPublic) return { kind: 'published' as const };
  const now = new Date();
  const document = makeDraftPayload(input, now.toISOString());
  if (existing) {
    const [updated] = await db.update(documents).set({ payload: document, status: 'Brouillon', isPublic: false, updatedAt: now })
      .where(and(ownedDocumentScope(input.id, ownerId), eq(documents.isPublic, false))).returning({ id: documents.id });
    return updated ? { kind: 'saved' as const, id: updated.id } : { kind: 'conflict' as const };
  }
  const [created] = await db.insert(documents).values({ id: input.id, ownerId, payload: document, status: 'Brouillon', isPublic: false }).onConflictDoNothing().returning({ id: documents.id });
  return created ? { kind: 'saved' as const, id: created.id } : { kind: 'conflict' as const };
}

export async function isAccountSuspended(ownerId: string) {
  const [account] = await db.select({ suspendedAt: user.suspendedAt }).from(user).where(eq(user.id, ownerId)).limit(1);
  return Boolean(account?.suspendedAt);
}

export async function deleteOwnedDocument(id: string, ownerId: string) {
  const [deleted] = await db.delete(documents).where(ownedDocumentScope(id, ownerId)).returning({ id: documents.id });
  return Boolean(deleted);
}

export async function hasDocumentEntitlement(documentId: string, ownerId: string) {
  const [row] = await db.select().from(documentEntitlements).where(and(eq(documentEntitlements.documentId, documentId), eq(documentEntitlements.ownerId, ownerId))).limit(1);
  return row ?? null;
}

export async function getOwnedEntitlementDetails(documentId: string, ownerId: string, paymentId: string) {
  const [[document], [payment]] = await Promise.all([
    db.select({ status: documents.status }).from(documents)
      .where(ownedDocumentScope(documentId, ownerId)).limit(1),
    db.select({ receiptNumber: documentPayments.receiptNumber }).from(documentPayments)
      .where(and(eq(documentPayments.id, paymentId), eq(documentPayments.ownerId, ownerId))).limit(1),
  ]);
  return { status: document?.status ?? 'En attente', receiptNumber: payment?.receiptNumber ?? null };
}

export async function getOwnedPaymentReceipt(paymentId: string, ownerId: string) {
  const [payment] = await db.select({ receiptNumber: documentPayments.receiptNumber }).from(documentPayments)
    .where(and(eq(documentPayments.id, paymentId), eq(documentPayments.ownerId, ownerId))).limit(1);
  return payment?.receiptNumber ?? null;
}

export async function getAdminOverviewData() {
  await requireAdmin();
  const now = new Date();
  const periods = getAdminPeriodStarts(now);
  const stalePendingBefore = new Date(now.getTime() - 30 * 60 * 1000);
  const [recentDocs, allUsers, totalUsers, totalDocuments, pendingDocuments, paidDocuments, sessions, metrics] = await Promise.all([
    db.select({ id: documents.id, ownerId: documents.ownerId, payload: documents.payload, status: documents.status, isPublic: documents.isPublic, updatedAt: documents.updatedAt, ownerEmail: user.email }).from(documents).leftJoin(user, eq(documents.ownerId, user.id)).orderBy(desc(documents.updatedAt)).limit(100),
    db.select({ id: user.id, email: user.email, createdAt: user.createdAt }).from(user).orderBy(desc(user.createdAt)).limit(1000),
    db.select({ value: count() }).from(user),
    db.select({ value: count() }).from(documents),
    db.select({ value: count() }).from(documents).where(eq(documents.status, 'En attente')),
    db.select({ value: count() }).from(documents).where(eq(documents.status, 'Payé')),
    db.select({ userId: session.userId, createdAt: session.createdAt }).from(session).orderBy(desc(session.createdAt)).limit(1000),
    loadAdminMetrics(periods, now, stalePendingBefore),
  ]);
  const lastSignIn = new Map<string, Date>();
  for (const item of sessions) if (!lastSignIn.has(item.userId)) lastSignIn.set(item.userId, item.createdAt);
  const recentDocuments = recentDocs.map((row) => {
    const payload = row.payload as InvoiceDocument;
    return { id: row.id, ownerId: row.ownerId, ownerEmail: row.ownerEmail || 'Compte supprimé', businessName: payload.business?.name || 'Entreprise', clientName: payload.client?.name || 'Client', type: payload.type, status: row.status, isPublic: row.isPublic, amount: payload.items?.reduce((sum, line) => sum + Math.max(0, line.quantity) * Math.max(0, line.unitPrice), 0) || 0, updatedAt: row.updatedAt.toISOString() };
  });
  return {
    stats: { users: totalUsers[0]?.value || 0, documents: totalDocuments[0]?.value || 0, pending: pendingDocuments[0]?.value || 0, paid: paidDocuments[0]?.value || 0 },
    metrics,
    recentUsers: allUsers.slice(0, 8).map((item) => ({ id: item.id, email: item.email, createdAt: item.createdAt.toISOString(), lastSignInAt: lastSignIn.get(item.id)?.toISOString() || null })),
    recentDocuments,
  };
}

async function loadAdminMetrics(periods: ReturnType<typeof getAdminPeriodStarts>, now: Date, stalePendingBefore: Date) {
  const [payments, createdDocuments, unlockedDocuments, newAccounts] = await Promise.all([
    db.select({
      dayRevenue: sql<string>`coalesce(sum(${documentPayments.amount}) filter (where ${documentPayments.status} = 'success' and ${documentPayments.performedAt} >= ${periods.day} and ${documentPayments.performedAt} <= ${now}), 0)`,
      weekRevenue: sql<string>`coalesce(sum(${documentPayments.amount}) filter (where ${documentPayments.status} = 'success' and ${documentPayments.performedAt} >= ${periods.week} and ${documentPayments.performedAt} <= ${now}), 0)`,
      monthRevenue: sql<string>`coalesce(sum(${documentPayments.amount}) filter (where ${documentPayments.status} = 'success' and ${documentPayments.performedAt} >= ${periods.month} and ${documentPayments.performedAt} <= ${now}), 0)`,
      succeeded: sql<string>`count(*) filter (where ${documentPayments.status} = 'success' and ${documentPayments.createdAt} >= ${periods.month} and ${documentPayments.createdAt} <= ${now})`,
      failed: sql<string>`count(*) filter (where ${documentPayments.status} = 'failed' and ${documentPayments.createdAt} >= ${periods.month} and ${documentPayments.createdAt} <= ${now})`,
      stalePending: sql<string>`count(*) filter (where ${documentPayments.status} = 'pending' and ${documentPayments.createdAt} >= ${periods.month} and ${documentPayments.createdAt} <= ${stalePendingBefore})`,
    }).from(documentPayments).where(eq(documentPayments.kind, 'creator_unlock')),
    db.select({
      day: sql<string>`count(*) filter (where ${documents.createdAt} >= ${periods.day} and ${documents.createdAt} <= ${now})`,
      week: sql<string>`count(*) filter (where ${documents.createdAt} >= ${periods.week} and ${documents.createdAt} <= ${now})`,
      month: sql<string>`count(*) filter (where ${documents.createdAt} >= ${periods.month} and ${documents.createdAt} <= ${now})`,
    }).from(documents),
    db.select({
      day: sql<string>`count(*) filter (where ${documentEntitlements.unlockedAt} >= ${periods.day} and ${documentEntitlements.unlockedAt} <= ${now})`,
      week: sql<string>`count(*) filter (where ${documentEntitlements.unlockedAt} >= ${periods.week} and ${documentEntitlements.unlockedAt} <= ${now})`,
      month: sql<string>`count(*) filter (where ${documentEntitlements.unlockedAt} >= ${periods.month} and ${documentEntitlements.unlockedAt} <= ${now})`,
    }).from(documentEntitlements),
    db.select({
      day: sql<string>`count(*) filter (where ${user.createdAt} >= ${periods.day} and ${user.createdAt} <= ${now})`,
      week: sql<string>`count(*) filter (where ${user.createdAt} >= ${periods.week} and ${user.createdAt} <= ${now})`,
      month: sql<string>`count(*) filter (where ${user.createdAt} >= ${periods.month} and ${user.createdAt} <= ${now})`,
    }).from(user),
  ]);
  const paymentCounts = payments[0];
  const succeeded = Number(paymentCounts?.succeeded ?? 0);
  const failed = Number(paymentCounts?.failed ?? 0);
  const stalePending = Number(paymentCounts?.stalePending ?? 0);
  const period = (revenue: string | number | undefined, created: string | number | undefined, unlocked: string | number | undefined, users: string | number | undefined) => ({
    revenueXof: Number(revenue ?? 0),
    documentsCreated: Number(created ?? 0),
    documentsUnlocked: Number(unlocked ?? 0),
    newUsers: Number(users ?? 0),
  });
  return {
    periods: {
      day: period(paymentCounts?.dayRevenue, createdDocuments[0]?.day, unlockedDocuments[0]?.day, newAccounts[0]?.day),
      week: period(paymentCounts?.weekRevenue, createdDocuments[0]?.week, unlockedDocuments[0]?.week, newAccounts[0]?.week),
      month: period(paymentCounts?.monthRevenue, createdDocuments[0]?.month, unlockedDocuments[0]?.month, newAccounts[0]?.month),
    },
    paymentSuccess: { succeeded, failed, stalePending, ratePercent: calculatePaymentSuccessRate(succeeded, failed, stalePending) },
  };
}

export async function isTermsAccepted(userId: string, version: string) {
  const [row] = await db.select({ userId: legalAcceptances.userId }).from(legalAcceptances)
    .where(and(eq(legalAcceptances.userId, userId), eq(legalAcceptances.termsVersion, version))).limit(1);
  return Boolean(row);
}

export async function recordTermsAcceptance(userId: string, version: string) {
  await db.insert(legalAcceptances).values({ userId, termsVersion: version }).onConflictDoNothing();
}

export async function getPublicDocument(id: string) {
  const [row] = await db.select({ id: documents.id, ownerId: documents.ownerId, payload: documents.payload,
    status: documents.status, isPublic: documents.isPublic, createdAt: documents.createdAt, updatedAt: documents.updatedAt })
    .from(documents).innerJoin(user, eq(documents.ownerId, user.id))
    .where(and(eq(documents.id, id), eq(documents.isPublic, true), isNull(user.suspendedAt))).limit(1);
  return row ?? null;
}

export async function getSuccessfulCustomerReceipts(documentId: string) {
  return db.select({ receiptNumber: documentPayments.receiptNumber, amount: documentPayments.amount, currency: documentPayments.currency, method: documentPayments.method, performedAt: documentPayments.performedAt })
    .from(documentPayments)
    .where(and(eq(documentPayments.documentId, documentId), eq(documentPayments.kind, 'customer_invoice'), eq(documentPayments.status, 'success')))
    .orderBy(desc(documentPayments.performedAt));
}

export async function getOwnedMerchantAccount(ownerId: string) {
  const [row] = await db.select({ sandbox: merchantPaymentAccounts.sandbox, updatedAt: merchantPaymentAccounts.updatedAt })
    .from(merchantPaymentAccounts).where(eq(merchantPaymentAccounts.ownerId, ownerId)).limit(1);
  return row ?? null;
}

export async function saveOwnedMerchantAccount(ownerId: string, encryptedKeys: string, sandbox: boolean) {
  await db.insert(merchantPaymentAccounts).values({ ownerId, encryptedKeys, sandbox, updatedAt: new Date() })
    .onConflictDoUpdate({ target: merchantPaymentAccounts.ownerId, set: { encryptedKeys, sandbox, updatedAt: new Date() } });
}

export async function approvePublicQuote(id: string) {
  const row = await getPublicDocument(id);
  if (!row || row.status !== 'En attente' || (row.payload as InvoiceDocument).type !== 'Devis') return false;
  const payload = { ...(row.payload as InvoiceDocument), status: 'Approuvé' as const, updatedAt: new Date().toISOString() };
  const [updated] = await db.update(documents).set({ payload, status: 'Approuvé', updatedAt: new Date() })
    .where(and(eq(documents.id, id), eq(documents.isPublic, true), eq(documents.status, 'En attente'))).returning({ id: documents.id });
  return Boolean(updated);
}
