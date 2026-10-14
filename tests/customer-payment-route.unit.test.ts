import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rateLimitResponse: vi.fn(),
  createCustomerPaymentIntent: vi.fn(),
  getOwnedMerchantKeys: vi.fn(),
  decryptMerchantKeys: vi.fn(),
  sameOriginError: vi.fn(),
}));

vi.mock('@/lib/rate-limit', () => ({ rateLimitResponse: mocks.rateLimitResponse }));
vi.mock('@/lib/data/access', () => ({ getPublicDocument: vi.fn(), isAccountSuspended: vi.fn().mockResolvedValue(false) }));
vi.mock('@/lib/data/payments', () => ({
  createCustomerPaymentIntent: mocks.createCustomerPaymentIntent,
  findPaymentIntent: vi.fn(),
  getOwnedMerchantKeys: mocks.getOwnedMerchantKeys,
  settlePayment: vi.fn(),
}));
vi.mock('@/lib/payments', () => ({ decryptMerchantKeys: mocks.decryptMerchantKeys, verifyKkiapay: vi.fn() }));
vi.mock('@/lib/security/origin', () => ({ sameOriginError: mocks.sameOriginError }));

import { POST } from '@/app/api/public/[id]/payments/route';

const documentId = '44444444-4444-4444-8444-444444444444';
const intent = { id: '55555555-5555-4555-8555-555555555555', partnerId: 'partner-a', amount: 1200 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rateLimitResponse.mockResolvedValue(null);
  mocks.createCustomerPaymentIntent.mockResolvedValue({ kind: 'ready', intent, document: { ownerId: 'owner-a' }, due: 1200 });
  mocks.getOwnedMerchantKeys.mockResolvedValue({ encryptedKeys: 'cipher', sandbox: true });
  mocks.decryptMerchantKeys.mockReturnValue({ publicKey: 'public-sandbox', sandbox: true });
  mocks.sameOriginError.mockReturnValue(null);
});

describe('public customer payment amount policy', () => {
  it.each([0, -1, 550.5, 5000])('ignores client-supplied amount %s and asks the server for a full-balance intent', async (amount) => {
    const response = await POST(new Request(`https://devisflash.example/api/public/${documentId}/payments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://devisflash.example' },
      body: JSON.stringify({ amount }),
    }), { params: Promise.resolve({ id: documentId }) });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.amount).toBe(1200);
    expect(mocks.createCustomerPaymentIntent).toHaveBeenCalledWith(documentId);
    expect(mocks.createCustomerPaymentIntent).toHaveBeenCalledTimes(1);
  });

  it('returns a conflict without creating a payment when the document is paid', async () => {
    mocks.createCustomerPaymentIntent.mockResolvedValue({ kind: 'paid' });
    const response = await POST(new Request(`https://devisflash.example/api/public/${documentId}/payments`, { method: 'POST', headers: { origin: 'https://devisflash.example' }, body: '{}' }), { params: Promise.resolve({ id: documentId }) });
    expect(response.status).toBe(409);
    expect(mocks.getOwnedMerchantKeys).not.toHaveBeenCalled();
  });
});
