import { afterEach, describe, expect, it, vi } from 'vitest';

const handlers = vi.hoisted(() => ({ GET: vi.fn(() => new Response('auth handler')), POST: vi.fn(() => new Response('auth handler')) }));
vi.mock('better-auth/next-js', () => ({ toNextJsHandler: () => handlers }));
vi.mock('@/lib/auth', () => ({ auth: {} }));
vi.mock('server-only', () => ({}));

import { GET } from '@/app/api/auth/[...all]/route';

describe('auth email configuration in production', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('returns 503 with a clear server diagnostic and never logs a link', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('DATABASE_URL', 'postgresql://configured.invalid/db');
    vi.stubEnv('BETTER_AUTH_SECRET', 'a'.repeat(40));
    vi.stubEnv('EMAIL_PROVIDER', '');
    vi.stubEnv('RESEND_API_KEY', '');
    vi.stubEnv('EMAIL_FROM', '');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await GET(new Request('https://devisflash.test/api/auth/get-session'));
    expect(response.status).toBe(503);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('transactional email configuration is incomplete'));
    expect(error).toHaveBeenCalledWith(expect.stringContaining('EMAIL_PROVIDER'));
    expect(JSON.stringify(error.mock.calls)).not.toContain('https://');
    expect(handlers.GET).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
