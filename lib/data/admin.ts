import 'server-only';
import { and, count, desc, eq, gte, ilike, lt, or, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { documents, documentPayments, user } from '@/lib/db/schema';
import { requireAdmin } from '@/lib/admin-access';

export type AdminPaymentStatus = 'pending' | 'success' | 'failed';
export type AdminPaymentQuery = {
  page: number;
  pageSize: number;
  status: AdminPaymentStatus | 'all';
  from?: Date;
  toExclusive?: Date;
  query?: string;
};

export async function getAdminPayments(input: AdminPaymentQuery) {
  await requireAdmin();
  const conditions = [];
  if (input.status !== 'all') conditions.push(eq(documentPayments.status, input.status));
  if (input.from) conditions.push(gte(documentPayments.createdAt, input.from));
  if (input.toExclusive) conditions.push(lt(documentPayments.createdAt, input.toExclusive));
  if (input.query) {
    const escaped = input.query.replace(/[\\%_]/g, '\\$&');
    const pattern = `%${escaped}%`;
    conditions.push(or(
      ilike(documentPayments.providerTransactionId, pattern),
      ilike(documentPayments.partnerId, pattern),
      sql`${documentPayments.documentId}::text ilike ${pattern}`,
    )!);
  }
  const filter = conditions.length ? and(...conditions) : undefined;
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
