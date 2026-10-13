import { and, eq, type SQL } from 'drizzle-orm';
import { documents, documentPayments } from '@/lib/db/schema';
import type { InvoiceDocument } from '@/lib/types';

export function ownedDocumentScope(documentId: string, ownerId: string): SQL {
  return and(eq(documents.id, documentId), eq(documents.ownerId, ownerId))!;
}

export function ownedPaymentScope(paymentId: string, ownerId: string, kind?: string): SQL {
  return and(eq(documentPayments.id, paymentId), eq(documentPayments.ownerId, ownerId), ...(kind ? [eq(documentPayments.kind, kind)] : []))!;
}

export function makeDraftPayload(input: InvoiceDocument, updatedAt = new Date().toISOString()): InvoiceDocument {
  return { ...input, status: 'Brouillon', isPublic: false, updatedAt };
}

export function isAllowlistedVerifiedAdmin(user: { email: string; emailVerified: boolean } | null | undefined, allowlist = process.env.ADMIN_EMAILS || '') {
  if (!user?.emailVerified) return false;
  const addresses = new Set(allowlist.split(',').map((item) => item.trim().toLowerCase()).filter(Boolean));
  return addresses.has(user.email.trim().toLowerCase());
}
