import { describe, expect, it } from 'vitest';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '@/lib/db/schema';
import { documents } from '@/lib/db/schema';
import { makeDraftPayload, ownedDocumentScope, ownedPaymentScope, isAllowlistedVerifiedAdmin } from '@/lib/data/authz';
import { emptyDocument } from '@/lib/types';

const testDb = drizzle.mock({ schema });
const documentB = '11111111-1111-4111-8111-111111111111';
const intentB = '22222222-2222-4222-8222-222222222222';
const userA = 'user-A';
const userB = 'user-B';

describe('authorization tenant scoping', () => {
  it('read, edit and delete queries for A always include the owner predicate for document B', () => {
    const where = ownedDocumentScope(documentB, userA);
    const read = testDb.select().from(documents).where(where).toSQL();
    const edit = testDb.update(documents).set({ status: 'Brouillon' }).where(where).toSQL();
    const remove = testDb.delete(documents).where(where).toSQL();
    for (const query of [read, edit, remove]) {
      expect(query.sql).toContain('owner_id');
      expect(query.params).toContain(documentB);
      expect(query.params).toContain(userA);
      expect(query.params).not.toContain(userB);
    }
  });

  it('payment intent lookups for A are scoped by both owner and creator-payment kind', () => {
    const query = testDb.select().from(schema.documentPayments).where(ownedPaymentScope(intentB, userA, 'creator_unlock')).toSQL();
    expect(query.sql).toContain('owner_id');
    expect(query.sql).toContain('kind');
    expect(query.params).toContain(intentB);
    expect(query.params).toContain(userA);
    expect(query.params).not.toContain(userB);
  });

  it('a client-supplied paid or public state is reset before draft persistence', () => {
    const forged = { ...emptyDocument(), id: documentB, status: 'Payé' as const, isPublic: true };
    const saved = makeDraftPayload(forged, '2026-10-13T00:00:00.000Z');
    expect(saved.status).toBe('Brouillon');
    expect(saved.isPublic).toBe(false);
  });

  it('admin access requires both a verified account and a server allowlist match', () => {
    expect(isAllowlistedVerifiedAdmin({ email: 'admin@example.test', emailVerified: true }, 'admin@example.test')).toBe(true);
    expect(isAllowlistedVerifiedAdmin({ email: 'admin@example.test', emailVerified: false }, 'admin@example.test')).toBe(false);
    expect(isAllowlistedVerifiedAdmin({ email: 'user@example.test', emailVerified: true }, 'admin@example.test')).toBe(false);
    expect(isAllowlistedVerifiedAdmin({ email: 'admin@example.test', emailVerified: true }, '')).toBe(false);
  });
});
