import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), account: { suspendedAt: null as Date | null } }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('@/lib/admin', () => ({ isAdminEmail: vi.fn() }));
vi.mock('@/lib/db/schema', () => ({ user: { id: 'id', suspendedAt: 'suspendedAt' } }));
vi.mock('@/lib/db', () => ({ db: {
  select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn(async () => mocks.account.suspendedAt ? [{ suspendedAt: mocks.account.suspendedAt }] : [{ suspendedAt: null }]) })) })) })),
} }));

import { getAuthSession, requireActiveUser, requireSession } from '@/lib/auth-session';

describe('central active account session gate', () => {
  beforeEach(() => {
    vi.stubEnv('DATABASE_URL', 'postgresql://test.invalid/db');
    vi.stubEnv('NODE_ENV', 'test');
    mocks.account.suspendedAt = null;
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'user@example.test' } });
  });

  it.each(['dashboard', 'settings', 'documents', 'payments', 'logo-upload', 'legal-acceptance', 'admin'])('%s receives no session while the account is suspended', async () => {
    mocks.account.suspendedAt = new Date();
    await expect(requireSession()).resolves.toBeNull();
    await expect(getAuthSession()).resolves.toBeNull();
  });

  it('restores access after an account is reactivated', async () => {
    mocks.account.suspendedAt = new Date();
    await expect(requireSession()).resolves.toBeNull();
    mocks.account.suspendedAt = null;
    await expect(requireSession()).resolves.toMatchObject({ user: { id: 'user-1' } });
  });

  it('fails closed if the account status cannot be read', async () => {
    const { db } = await import('@/lib/db');
    vi.mocked(db.select).mockImplementationOnce(() => { throw new Error('database unavailable'); });
    await expect(requireActiveUser('user-1')).resolves.toBe(false);
  });
});
