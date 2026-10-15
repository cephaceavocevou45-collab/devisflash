import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getAuthSession: vi.fn() }));
vi.mock('@/lib/auth-session', () => ({ getAuthSession: mocks.getAuthSession }));
vi.mock('@/components/InvoiceEditor', () => ({ InvoiceEditor: () => null }));
vi.mock('next/navigation', () => ({ redirect: (path: string) => { throw new Error(`REDIRECT:${path}`); } }));

import CreatePage from '@/app/create/page';

describe('/create authentication gate', () => {
  afterEach(() => vi.clearAllMocks());

  it('redirects a visitor to account creation and preserves the creation destination', async () => {
    mocks.getAuthSession.mockResolvedValue(null);
    await expect(CreatePage()).rejects.toThrow('REDIRECT:/signup?next=%2Fcreate');
  });

  it('redirects an unverified user to login before rendering the editor', async () => {
    mocks.getAuthSession.mockResolvedValue({ user: { id: 'user-1', emailVerified: false } });
    await expect(CreatePage()).rejects.toThrow('REDIRECT:/login?next=%2Fcreate');
  });

  it('renders the editor only for a verified signed-in user', async () => {
    mocks.getAuthSession.mockResolvedValue({ user: { id: 'user-1', emailVerified: true } });
    const result = await CreatePage();
    expect(result).toBeTruthy();
  });
});
