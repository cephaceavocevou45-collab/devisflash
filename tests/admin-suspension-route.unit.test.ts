import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ requireAdmin: vi.fn(), adminApiErrorResponse: vi.fn(), setAdminUserSuspension: vi.fn(), sameOriginError: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/admin-access', () => ({ requireAdmin: mocks.requireAdmin, adminApiErrorResponse: mocks.adminApiErrorResponse }));
vi.mock('@/lib/data/admin', () => ({ setAdminUserSuspension: mocks.setAdminUserSuspension }));
vi.mock('@/lib/security/origin', () => ({ sameOriginError: mocks.sameOriginError }));

import { PATCH } from '@/app/api/admin/users/[id]/suspension/route';

const params = Promise.resolve({ id: 'user-B' });
const request = (body: unknown) => new Request('https://example.test/api/admin/users/user-B/suspension', {
  method: 'PATCH', headers: { origin: 'https://example.test', 'content-type': 'application/json', 'user-agent': 'test-agent' }, body: JSON.stringify(body),
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({ id: 'admin-1' });
  mocks.adminApiErrorResponse.mockReturnValue(null);
  mocks.sameOriginError.mockReturnValue(null);
  mocks.setAdminUserSuspension.mockResolvedValue({ kind: 'suspended' });
});

describe('admin user suspension route', () => {
  it('requires a reason and passes request metadata to the transactional DAL', async () => {
    const response = await PATCH(request({ suspended: true, reason: 'Violation repetee des conditions.' }), { params });
    expect(response.status).toBe(200);
    expect(mocks.setAdminUserSuspension).toHaveBeenCalledWith(expect.objectContaining({ targetUserId: 'user-B', suspended: true, reason: 'Violation repetee des conditions.', userAgent: 'test-agent' }));
  });

  it('rejects a non-admin before calling the DAL', async () => {
    mocks.requireAdmin.mockRejectedValue(new Error('denied'));
    mocks.adminApiErrorResponse.mockReturnValue(Response.json({ error: 'Acces refuse.' }, { status: 401 }));
    const response = await PATCH(request({ suspended: true, reason: 'Violation repetee des conditions.' }), { params });
    expect(response.status).toBe(401);
    expect(mocks.setAdminUserSuspension).not.toHaveBeenCalled();
  });

  it('rejects cross-origin mutations before authentication', async () => {
    mocks.sameOriginError.mockReturnValue(new Response('forbidden', { status: 403 }));
    const response = await PATCH(request({ suspended: true, reason: 'Violation repetee des conditions.' }), { params });
    expect(response.status).toBe(403);
    expect(mocks.requireAdmin).not.toHaveBeenCalled();
  });
});
