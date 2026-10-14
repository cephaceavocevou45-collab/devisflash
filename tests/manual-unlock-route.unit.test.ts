import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(), adminApiErrorResponse: vi.fn(), getAdminUnlockIntent: vi.fn(),
  manuallyUnlockPayment: vi.fn(), getPlatformMerchant: vi.fn(), verifyKkiapay: vi.fn(),
  sameOriginError: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/admin-access', () => ({ requireAdmin: mocks.requireAdmin, adminApiErrorResponse: mocks.adminApiErrorResponse }));
vi.mock('@/lib/data/admin', () => ({ getAdminUnlockIntent: mocks.getAdminUnlockIntent, manuallyUnlockPayment: mocks.manuallyUnlockPayment }));
vi.mock('@/lib/payments', () => ({ getPlatformMerchant: mocks.getPlatformMerchant, verifyKkiapay: mocks.verifyKkiapay }));
vi.mock('@/lib/security/origin', () => ({ sameOriginError: mocks.sameOriginError }));

import { POST } from '@/app/api/admin/payments/manual-unlock/route';

const intent = { id: 'payment-1', documentId: 'doc-1', ownerId: 'user-1', kind: 'creator_unlock', amount: 500, partnerId: 'partner-1', status: 'pending', transactionId: null };
const verified = { status: 'SUCCESS', transactionId: 'txn-1', amount: 500, partnerId: 'partner-1', method: 'Mobile Money', performedAt: '2026-10-14T12:00:00.000Z' };
const request = (body: unknown) => new Request('https://example.test/api/admin/payments/manual-unlock', {
  method: 'POST', headers: { origin: 'https://example.test', 'content-type': 'application/json' }, body: JSON.stringify(body),
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({ id: 'admin-1' });
  mocks.adminApiErrorResponse.mockReturnValue(null);
  mocks.sameOriginError.mockReturnValue(null);
  mocks.getAdminUnlockIntent.mockResolvedValue(intent);
  mocks.getPlatformMerchant.mockReturnValue({ publicKey: 'public', privateKey: 'private', secretKey: 'secret', sandbox: true });
  mocks.verifyKkiapay.mockResolvedValue(verified);
  mocks.manuallyUnlockPayment.mockResolvedValue({ kind: 'unlocked', documentId: 'doc-1' });
});

describe('manual KKiaPay unlock route', () => {
  it('server-verifies the transaction before asking the DAL to unlock', async () => {
    const response = await POST(request({ paymentId: 'payment-1', transactionId: 'txn-1', reason: 'Vérification manuelle après confirmation client.' }));
    expect(response.status).toBe(200);
    expect(mocks.verifyKkiapay).toHaveBeenCalledWith(expect.any(Object), 'txn-1');
    expect(mocks.manuallyUnlockPayment).toHaveBeenCalledWith(expect.objectContaining({ paymentId: 'payment-1', transactionId: 'txn-1', amount: 500, partnerId: 'partner-1' }));
  });

  it('refuses an unverified amount, status, or transaction identifier', async () => {
    mocks.verifyKkiapay.mockResolvedValue({ ...verified, amount: 499 });
    const response = await POST(request({ paymentId: 'payment-1', transactionId: 'txn-1', reason: 'Vérification manuelle après confirmation client.' }));
    expect(response.status).toBe(402);
    expect(mocks.manuallyUnlockPayment).not.toHaveBeenCalled();
  });

  it('requires a reason of at least twenty characters', async () => {
    const response = await POST(request({ paymentId: 'payment-1', transactionId: 'txn-1', reason: 'Court' }));
    expect(response.status).toBe(400);
    expect(mocks.verifyKkiapay).not.toHaveBeenCalled();
  });

  it('returns idempotent success when the DAL reports a replay', async () => {
    mocks.manuallyUnlockPayment.mockResolvedValue({ kind: 'duplicate', documentId: 'doc-1' });
    const response = await POST(request({ paymentId: 'payment-1', transactionId: 'txn-1', reason: 'Vérification manuelle après confirmation client.' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'duplicate', documentId: 'doc-1' });
  });

  it('rejects a cross-origin request before checking payment details', async () => {
    mocks.sameOriginError.mockReturnValue(new Response('forbidden', { status: 403 }));
    const response = await POST(request({}));
    expect(response.status).toBe(403);
    expect(mocks.requireAdmin).not.toHaveBeenCalled();
  });

  it('rejects a non-admin before looking up or unlocking a payment', async () => {
    mocks.requireAdmin.mockRejectedValue(new Error('denied'));
    mocks.adminApiErrorResponse.mockReturnValue(Response.json({ error: 'Accès refusé.' }, { status: 401 }));
    const response = await POST(request({ paymentId: 'payment-1', transactionId: 'txn-1', reason: 'Vérification manuelle après confirmation client.' }));
    expect(response.status).toBe(401);
    expect(mocks.getAdminUnlockIntent).not.toHaveBeenCalled();
    expect(mocks.manuallyUnlockPayment).not.toHaveBeenCalled();
  });
});
