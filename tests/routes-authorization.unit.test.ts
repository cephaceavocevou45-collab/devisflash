import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  getOwnedDocument: vi.fn(),
  saveDraft: vi.fn(),
  deleteOwnedDocument: vi.fn(),
  hasDocumentEntitlement: vi.fn(),
  getOwnedEntitlementDetails: vi.fn(),
  getOwnedPaymentReceipt: vi.fn(),
  getAdminOverviewData: vi.fn(),
  getAdminPayments: vi.fn(),
  getAdminWebhookEvents: vi.fn(),
  getAdminUsers: vi.fn(),
  isTermsAccepted: vi.fn(),
  isAccountSuspended: vi.fn(),
  latestPendingIntent: vi.fn(),
  createPaymentIntent: vi.fn(),
  findPaymentIntent: vi.fn(),
  settlePayment: vi.fn(),
  rateLimitResponse: vi.fn(),
  configuredDocumentPrice: vi.fn(),
  getPlatformMerchant: vi.fn(),
  verifyKkiapay: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth-session', () => ({ getAuthSession: mocks.getAuthSession }));
vi.mock('@/lib/admin', () => ({ isAdminEmail: (email: string | null | undefined) => Boolean(email && (process.env.ADMIN_EMAILS || '').split(',').some((candidate) => candidate.trim().toLowerCase() === email.trim().toLowerCase())) }));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/data/access', () => ({
  getOwnedDocument: mocks.getOwnedDocument,
  saveDraft: mocks.saveDraft,
  deleteOwnedDocument: mocks.deleteOwnedDocument,
  hasDocumentEntitlement: mocks.hasDocumentEntitlement,
  getOwnedEntitlementDetails: mocks.getOwnedEntitlementDetails,
  getOwnedPaymentReceipt: mocks.getOwnedPaymentReceipt,
  getAdminOverviewData: mocks.getAdminOverviewData,
  isTermsAccepted: mocks.isTermsAccepted,
  isAccountSuspended: mocks.isAccountSuspended,
}));
vi.mock('@/lib/data/payments', () => ({
  latestPendingIntent: mocks.latestPendingIntent,
  createPaymentIntent: mocks.createPaymentIntent,
  findPaymentIntent: mocks.findPaymentIntent,
  settlePayment: mocks.settlePayment,
}));
vi.mock('@/lib/data/admin', () => ({ getAdminPayments: mocks.getAdminPayments, getAdminWebhookEvents: mocks.getAdminWebhookEvents, getAdminUsers: mocks.getAdminUsers }));
vi.mock('@/lib/rate-limit', () => ({ rateLimitResponse: mocks.rateLimitResponse }));
vi.mock('@/lib/payments', () => ({
  configuredDocumentPrice: mocks.configuredDocumentPrice,
  getPlatformMerchant: mocks.getPlatformMerchant,
  verifyKkiapay: mocks.verifyKkiapay,
}));

import { GET as getDocument } from '@/app/api/documents/[id]/route';
import { POST as saveDocument, DELETE as removeDocument } from '@/app/api/documents/route';
import { GET as getAdminOverview } from '@/app/api/admin/overview/route';
import { GET as getAdminPayments } from '@/app/api/admin/payments/route';
import { GET as getAdminWebhooks } from '@/app/api/admin/webhooks/route';
import { GET as getAdminUsers } from '@/app/api/admin/users/route';
import { GET as getEntitlement } from '@/app/api/documents/[id]/entitlement/route';
import { POST as startUnlock, PUT as confirmUnlock } from '@/app/api/payments/unlock/route';

const ownerA = { id: 'user-A', email: 'a@example.test', emailVerified: true, name: 'A' };
const documentB = '11111111-1111-4111-8111-111111111111';
const documentA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const intentA = { id: '22222222-2222-4222-8222-222222222222', ownerId: ownerA.id, documentId: documentA, kind: 'creator_unlock' as const, amount: 200, partnerId: 'partner-A', status: 'pending', providerTransactionId: null, method: null, performedAt: null, receiptNumber: null, currency: 'XOF', createdAt: new Date() };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgresql://test.invalid/db');
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'http://local');
  vi.stubEnv('ADMIN_EMAILS', 'Admin@Example.test');
  mocks.getAuthSession.mockResolvedValue({ user: ownerA });
  mocks.getOwnedDocument.mockResolvedValue(null);
  mocks.saveDraft.mockResolvedValue({ kind: 'conflict' });
  mocks.deleteOwnedDocument.mockResolvedValue(false);
  mocks.hasDocumentEntitlement.mockResolvedValue(null);
  mocks.getOwnedEntitlementDetails.mockResolvedValue({ status: 'Payé', receiptNumber: 'DF-RECEIPT' });
  mocks.getOwnedPaymentReceipt.mockResolvedValue('DF-RECEIPT');
  mocks.getAdminOverviewData.mockResolvedValue({ stats: { users: 1, documents: 0, pending: 0, paid: 0 }, recentUsers: [], recentDocuments: [] });
  mocks.getAdminPayments.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
  mocks.getAdminWebhookEvents.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
  mocks.getAdminUsers.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
  mocks.isTermsAccepted.mockResolvedValue(true);
  mocks.isAccountSuspended.mockResolvedValue(false);
  mocks.rateLimitResponse.mockResolvedValue(null);
  mocks.configuredDocumentPrice.mockReturnValue(200);
  mocks.getPlatformMerchant.mockReturnValue({ publicKey: 'sandbox-key', privateKey: 'private', secretKey: 'secret', sandbox: true });
  mocks.latestPendingIntent.mockResolvedValue(null);
  mocks.createPaymentIntent.mockResolvedValue(intentA);
});

describe('API tenant authorization', () => {
  it('A ne peut pas lire le document privé de B', async () => {
    const response = await getDocument(new Request('http://local'), { params: Promise.resolve({ id: documentB }) });
    expect(response.status).toBe(404);
    expect(mocks.getOwnedDocument).toHaveBeenCalledWith(documentB, ownerA.id);
  });

  it('A ne peut pas modifier ni supprimer le document de B', async () => {
    const payload = { id: documentB, business: { name: 'Atelier' }, client: { name: 'Client' }, items: [{ id: 'line', description: 'service', quantity: 1, unitPrice: 100 }] };
    const update = await saveDocument(new Request('http://local/api/documents', { method: 'POST', headers: { origin: 'http://local', 'content-type': 'application/json' }, body: JSON.stringify(payload) }));
    const removal = await removeDocument(new Request(`http://local/api/documents?id=${documentB}`, { method: 'DELETE', headers: { origin: 'http://local' } }));
    expect(update.status).toBe(409);
    expect(removal.status).toBe(404);
    expect(mocks.saveDraft).toHaveBeenCalledWith(ownerA.id, expect.objectContaining({ id: documentB }));
    expect(mocks.deleteOwnedDocument).toHaveBeenCalledWith(documentB, ownerA.id);
  });

  it('A ne peut pas créer ou confirmer le déblocage du document de B', async () => {
    const start = await startUnlock(new Request('http://local/api/payments/unlock', { method: 'POST', headers: { origin: 'http://local', 'content-type': 'application/json' }, body: JSON.stringify({ id: documentB }) }));
    expect(start.status).toBe(404);
    expect(mocks.createPaymentIntent).not.toHaveBeenCalled();

    mocks.findPaymentIntent.mockResolvedValue(null);
    const confirmation = await confirmUnlock(new Request('http://local/api/payments/unlock', { method: 'PUT', headers: { origin: 'http://local', 'content-type': 'application/json' }, body: JSON.stringify({ intentId: 'intent-B', transactionId: 'tx-B' }) }));
    expect(confirmation.status).toBe(404);
    expect(mocks.findPaymentIntent).toHaveBeenCalledWith('intent-B', ownerA.id, 'creator_unlock');
    expect(mocks.verifyKkiapay).not.toHaveBeenCalled();
  });

  it('un non-admin ne peut pas appeler la route admin', async () => {
    const response = await getAdminOverview(new Request('http://local/api/admin/overview'));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Accès réservé à l’administration.' });
  });

  it('l’aperçu admin autorisé charge ses données par la DAL avec e-mail normalisé', async () => {
    mocks.getAuthSession.mockResolvedValue({ user: { ...ownerA, email: ' admin@example.test ' } });
    const response = await getAdminOverview(new Request('http://local/api/admin/overview'));
    expect(response.status).toBe(200);
    expect(mocks.getAdminOverviewData).toHaveBeenCalledOnce();
  });

  it('un admin non vérifié et un utilisateur non connecté reçoivent la même réponse', async () => {
    mocks.getAuthSession.mockResolvedValue({ user: { ...ownerA, email: 'admin@example.test', emailVerified: false } });
    const unverified = await getAdminOverview(new Request('http://local/api/admin/overview'));
    mocks.getAuthSession.mockResolvedValue(null);
    const anonymous = await getAdminOverview(new Request('http://local/api/admin/overview'));
    expect(unverified.status).toBe(401);
    expect(anonymous.status).toBe(401);
    expect(await unverified.json()).toEqual(await anonymous.json());
  });

  it('la route admin applique le rate limiting partagé', async () => {
    mocks.rateLimitResponse.mockResolvedValueOnce(new Response('rate limited', { status: 429 }));
    const result = await getAdminOverview(new Request('http://local/api/admin/overview'));
    expect(result.status).toBe(429);
    expect(mocks.rateLimitResponse).toHaveBeenCalledWith(expect.any(Request), 'admin-api', 60, 60);
    expect(mocks.getAuthSession).not.toHaveBeenCalled();
  });

  it('la route paiements admin refuse un compte non-admin et applique sa limite', async () => {
    const denied = await getAdminPayments(new Request('http://local/api/admin/payments'));
    expect(denied.status).toBe(401);
    expect(await denied.json()).toEqual({ error: 'Accès réservé à l’administration.' });
    mocks.getAuthSession.mockResolvedValue({ user: { ...ownerA, email: 'admin@example.test' } });
    mocks.rateLimitResponse.mockResolvedValueOnce(new Response('rate limited', { status: 429 }));
    const limited = await getAdminPayments(new Request('http://local/api/admin/payments'));
    expect(limited.status).toBe(429);
    expect(mocks.rateLimitResponse).toHaveBeenLastCalledWith(expect.any(Request), 'admin-api', 60, 60);
  });

  it('les filtres et la pagination des paiements sont transmis au serveur', async () => {
    mocks.getAuthSession.mockResolvedValue({ user: { ...ownerA, email: 'admin@example.test' } });
    const response = await getAdminPayments(new Request('http://local/api/admin/payments?page=2&pageSize=10&status=failed&from=2026-10-01&to=2026-10-14&q=tx-123'));
    expect(response.status).toBe(200);
    expect(mocks.getAdminPayments).toHaveBeenCalledWith({
      page: 2,
      pageSize: 10,
      status: 'failed',
      from: new Date('2026-09-30T23:00:00.000Z'),
      toExclusive: new Date('2026-10-14T23:00:00.000Z'),
      query: 'tx-123',
    });
  });

  it('la route paiements rejette une date invalide et une taille excessive', async () => {
    mocks.getAuthSession.mockResolvedValue({ user: { ...ownerA, email: 'admin@example.test' } });
    const invalidDate = await getAdminPayments(new Request('http://local/api/admin/payments?from=2026-02-30'));
    const oversized = await getAdminPayments(new Request('http://local/api/admin/payments?pageSize=500'));
    expect(invalidDate.status).toBe(400);
    expect(oversized.status).toBe(400);
    expect(mocks.getAdminPayments).not.toHaveBeenCalled();
  });
  it('la route journal des webhooks requiert un admin et transmet filtres et dates au serveur', async () => {
    const denied = await getAdminWebhooks(new Request('http://local/api/admin/webhooks'));
    expect(denied.status).toBe(401);
    mocks.getAuthSession.mockResolvedValue({ user: { ...ownerA, email: 'admin@example.test' } });
    mocks.getAdminWebhookEvents.mockResolvedValueOnce({ items: [{ id: 'evt-1', transactionId: 'tx-123', status: 'rejected', reason: 'invalid_signature', receivedAt: '2026-10-14T10:00:00.000Z' }], page: 3, pageSize: 10, total: 22, totalPages: 3 });
    const response = await getAdminWebhooks(new Request('http://local/api/admin/webhooks?page=3&pageSize=10&status=rejected&from=2026-10-01&to=2026-10-14&q=tx-123'));
    expect(response.status).toBe(200);
    expect(mocks.getAdminWebhookEvents).toHaveBeenCalledWith({
      page: 3,
      pageSize: 10,
      status: 'rejected',
      from: new Date('2026-09-30T23:00:00.000Z'),
      toExclusive: new Date('2026-10-14T23:00:00.000Z'),
      query: 'tx-123',
    });
    const body = await response.json();
    expect(Object.keys(body.items[0]).sort()).toEqual(['id', 'reason', 'receivedAt', 'status', 'transactionId'].sort());
    expect(body.items[0]).not.toHaveProperty('signature');
    expect(body.items[0]).not.toHaveProperty('payload');
  });

  it('la route journal webhook rejette les statuts et dates invalides', async () => {
    mocks.getAuthSession.mockResolvedValue({ user: { ...ownerA, email: 'admin@example.test' } });
    const invalidStatus = await getAdminWebhooks(new Request('http://local/api/admin/webhooks?status=signature'));
    const invalidRange = await getAdminWebhooks(new Request('http://local/api/admin/webhooks?from=2026-10-15&to=2026-10-14'));
    expect(invalidStatus.status).toBe(400);
    expect(invalidRange.status).toBe(400);
    expect(mocks.getAdminWebhookEvents).not.toHaveBeenCalled();
  });

  it('la recherche utilisateurs admin est protégée et exécutée côté serveur avec pagination', async () => {
    const denied = await getAdminUsers(new Request('http://local/api/admin/users'));
    expect(denied.status).toBe(401);
    mocks.getAuthSession.mockResolvedValue({ user: { ...ownerA, email: 'admin@example.test' } });
    const response = await getAdminUsers(new Request('http://local/api/admin/users?page=2&pageSize=10&q=macevo'));
    expect(response.status).toBe(200);
    expect(mocks.getAdminUsers).toHaveBeenCalledWith({ page: 2, pageSize: 10, query: 'macevo' });
  });

  it('la recherche utilisateurs rejette les requêtes et tailles hors limites', async () => {
    mocks.getAuthSession.mockResolvedValue({ user: { ...ownerA, email: 'admin@example.test' } });
    const tooLong = await getAdminUsers(new Request(`http://local/api/admin/users?q=${'x'.repeat(101)}`));
    const oversized = await getAdminUsers(new Request('http://local/api/admin/users?pageSize=100'));
    expect(tooLong.status).toBe(400);
    expect(oversized.status).toBe(400);
    expect(mocks.getAdminUsers).not.toHaveBeenCalled();
  });

  it('signale une migration de schéma manquante pour la liste des utilisateurs sans exposer les détails SQL', async () => {
    mocks.getAuthSession.mockResolvedValue({ user: { ...ownerA, email: 'admin@example.test' } });
    mocks.getAdminUsers.mockRejectedValueOnce(Object.assign(new Error('column user.suspended_at does not exist'), { code: '42703' }));
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await getAdminUsers(new Request('http://local/api/admin/users'));
    const body = await response.json();
    expect(response.status).toBe(503);
    expect(body.kind).toBe('migration_missing');
    expect(body.error).toContain('npm run db:migrate');
    expect(JSON.stringify(body)).not.toContain('suspended_at');
    expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('missing column user.suspended_at (PostgreSQL 42703)'));
    errorLog.mockRestore();
  });

  it('journalise la relation absente sans renvoyer le nom SQL au navigateur', async () => {
    mocks.getAuthSession.mockResolvedValue({ user: { ...ownerA, email: 'admin@example.test' } });
    mocks.getAdminUsers.mockRejectedValueOnce(Object.assign(new Error('relation "session" does not exist'), { code: '42P01' }));
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await getAdminUsers(new Request('http://local/api/admin/users'));
    const body = await response.json();
    expect(response.status).toBe(503);
    expect(body.kind).toBe('migration_missing');
    expect(JSON.stringify(body)).not.toContain('session');
    expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('missing relation session (PostgreSQL 42P01)'));
    errorLog.mockRestore();
  });

  it('signale une indisponibilité PostgreSQL sans révéler les détails de connexion', async () => {
    mocks.getAuthSession.mockResolvedValue({ user: { ...ownerA, email: 'admin@example.test' } });
    mocks.getAdminUsers.mockRejectedValueOnce(Object.assign(new Error('private connection details'), { code: 'ECONNREFUSED' }));
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await getAdminUsers(new Request('http://local/api/admin/users'));
    const body = await response.json();
    expect(response.status).toBe(503);
    expect(body.kind).toBe('database_unavailable');
    expect(body.error).toContain('base de données est temporairement inaccessible');
    expect(JSON.stringify(body)).not.toContain('private connection details');
    expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('ECONNREFUSED'));
    errorLog.mockRestore();
  });

  it('retourne un type d’erreur distinct et sûr pour une panne inattendue', async () => {
    mocks.getAuthSession.mockResolvedValue({ user: { ...ownerA, email: 'admin@example.test' } });
    mocks.getAdminUsers.mockRejectedValueOnce(new Error('private database URL must not be returned'));
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await getAdminUsers(new Request('http://local/api/admin/users'));
    const body = await response.json();
    expect(response.status).toBe(500);
    expect(body.kind).toBe('internal_error');
    expect(JSON.stringify(body)).not.toContain('private database URL');
    expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('unexpected failure (Error)'));
    errorLog.mockRestore();
  });

  it('l’entitlement expose les détails du propriétaire courant via la DAL', async () => {
    mocks.hasDocumentEntitlement.mockResolvedValue({ paymentId: 'payment-A' });
    const response = await getEntitlement(new Request(`http://local/api/documents/${documentA}/entitlement`), { params: Promise.resolve({ id: documentA }) });
    expect(await response.json()).toEqual({ unlocked: true, status: 'Payé', receiptNumber: 'DF-RECEIPT' });
    expect(mocks.getOwnedEntitlementDetails).toHaveBeenCalledWith(documentA, ownerA.id, 'payment-A');
  });

  it('le reçu de déblocage est lu via la DAL avec le propriétaire courant', async () => {
    mocks.getOwnedDocument.mockResolvedValue({ id: documentA, ownerId: ownerA.id, isPublic: false });
    mocks.hasDocumentEntitlement.mockResolvedValue({ paymentId: 'payment-A' });
    const response = await startUnlock(new Request('http://local/api/payments/unlock', { method: 'POST', headers: { origin: 'http://local', 'content-type': 'application/json' }, body: JSON.stringify({ id: documentA }) }));
    expect(await response.json()).toMatchObject({ unlocked: true, documentId: documentA, receiptNumber: 'DF-RECEIPT' });
    expect(mocks.getOwnedPaymentReceipt).toHaveBeenCalledWith('payment-A', ownerA.id);
  });

  it('le client ne peut pas imposer le statut du paiement dans sa requête', async () => {
    mocks.findPaymentIntent.mockResolvedValueOnce(intentA).mockResolvedValueOnce({ ...intentA, status: 'success', receiptNumber: 'DF-2026-22222222' });
    mocks.getOwnedDocument.mockResolvedValue({ id: documentA, ownerId: ownerA.id, isPublic: false });
    mocks.verifyKkiapay.mockResolvedValue({ status: 'SUCCESS', transactionId: 'tx-verified', amount: 200, partnerId: 'partner-A', method: 'Mobile Money', performedAt: '2026-10-13T00:00:00.000Z' });
    mocks.settlePayment.mockResolvedValue('applied');
    const response = await confirmUnlock(new Request('http://local/api/payments/unlock', { method: 'PUT', headers: { origin: 'http://local', 'content-type': 'application/json' }, body: JSON.stringify({ intentId: intentA.id, transactionId: 'tx-verified', status: 'Payé', ownerId: 'user-B' }) }));
    expect(response.status).toBe(200);
    expect(mocks.settlePayment).toHaveBeenCalledWith(intentA.id, 'tx-verified', 'success', 'Mobile Money', '2026-10-13T00:00:00.000Z');
  });
});
