import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ requireAdmin: vi.fn(), adminApiErrorResponse: vi.fn(), getAdminPaymentsForExport: vi.fn(), sameOriginError: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/admin-access', () => ({ requireAdmin: mocks.requireAdmin, adminApiErrorResponse: mocks.adminApiErrorResponse }));
vi.mock('@/lib/data/admin', () => ({ getAdminPaymentsForExport: mocks.getAdminPaymentsForExport }));
vi.mock('@/lib/security/origin', () => ({ sameOriginError: mocks.sameOriginError }));

import { POST } from '@/app/api/admin/payments/export/route';

const request = (query = '') => new Request(`https://example.test/api/admin/payments/export${query}`, { method: 'POST', headers: { origin: 'https://example.test' } });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({ id: 'admin-1' });
  mocks.adminApiErrorResponse.mockReturnValue(null);
  mocks.sameOriginError.mockReturnValue(null);
  mocks.getAdminPaymentsForExport.mockResolvedValue([{
    transactionId: '=2+2', partnerId: '+cmd', documentId: 'doc-1', ownerEmail: '@SUM(A1:A2)', status: 'success',
    kind: 'creator_unlock', amount: 4500, currency: 'XOF', createdAt: new Date('2026-10-14T12:00:00Z'), performedAt: null,
  }]);
});

describe('admin CSV export route', () => {
  it('requires same-origin admin access and applies the filters server-side', async () => {
    const response = await POST(request('?status=success&from=2026-10-01&q=abc'));
    expect(response.status).toBe(200);
    expect(mocks.getAdminPaymentsForExport).toHaveBeenCalledWith(expect.objectContaining({ status: 'success', query: 'abc', pageSize: 5000 }));
    expect(response.headers.get('content-disposition')).toContain('devisflash-paiements.csv');
  });

  it('neutralizes spreadsheet formulas in exported values', async () => {
    const response = await POST(request());
    const csv = await response.text();
    expect(csv).toContain('"\'=2+2"');
    expect(csv).toContain('"\'+cmd"');
    expect(csv).toContain('"\'@SUM(A1:A2)"');
  });

  it('rejects a non-admin before querying the export data', async () => {
    const denied = Response.json({ error: 'Accès refusé.' }, { status: 401 });
    mocks.requireAdmin.mockRejectedValue(new Error('denied'));
    mocks.adminApiErrorResponse.mockReturnValue(denied);
    const response = await POST(request());
    expect(response.status).toBe(401);
    expect(mocks.getAdminPaymentsForExport).not.toHaveBeenCalled();
  });

  it('rejects a cross-origin request before authentication', async () => {
    mocks.sameOriginError.mockReturnValue(new Response('forbidden', { status: 403 }));
    const response = await POST(request());
    expect(response.status).toBe(403);
    expect(mocks.requireAdmin).not.toHaveBeenCalled();
  });
});
