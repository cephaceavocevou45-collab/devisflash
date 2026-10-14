import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({ db: { execute: mocks.execute } }));

import { rateLimitResponse } from '@/lib/rate-limit';

describe('rate limiter failures', () => {
  const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
  const infoLog = vi.spyOn(console, 'info').mockImplementation(() => {});

  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('DATABASE_URL', 'postgresql://database-secret.invalid/db');
    vi.stubEnv('RATE_LIMIT_SECRET', 'super-secret-rate-limit-key');
    mocks.execute.mockReset().mockResolvedValue({ rows: [{ request_count: 1, window_started_at: new Date() }] });
    errorLog.mockClear();
    infoLog.mockClear();
  });

  afterEach(() => vi.unstubAllEnvs());

  it('journalise explicitement RATE_LIMIT_SECRET manquant, sans afficher de valeur secrète', async () => {
    vi.stubEnv('RATE_LIMIT_SECRET', '');
    const response = await rateLimitResponse(new Request('https://example.test'), 'test', 5);
    expect(response?.status).toBe(503);
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(errorLog).toHaveBeenCalledWith('Rate limiter unavailable: required secret is missing.');
    expect(infoLog).toHaveBeenCalledWith('[DEV] RATE_LIMIT_SECRET manquant');
    expect(JSON.stringify([errorLog.mock.calls, infoLog.mock.calls])).not.toContain('super-secret-rate-limit-key');
  });

  it('journalise une base PostgreSQL injoignable avec une aide de développement', async () => {
    mocks.execute.mockRejectedValueOnce(Object.assign(new Error('sensitive connection detail'), { code: 'ECONNREFUSED' }));
    const response = await rateLimitResponse(new Request('https://example.test'), 'test', 5);
    expect(response?.status).toBe(503);
    expect(errorLog).toHaveBeenCalledWith('Rate limiter unavailable: database connection failed.');
    expect(infoLog).toHaveBeenCalledWith(expect.stringContaining('Base de données injoignable'));
    expect(JSON.stringify([errorLog.mock.calls, infoLog.mock.calls])).not.toContain('sensitive connection detail');
    expect(JSON.stringify([errorLog.mock.calls, infoLog.mock.calls])).not.toContain('super-secret-rate-limit-key');
  });

  it('journalise une table api_rate_limits absente et indique la migration à exécuter', async () => {
    mocks.execute.mockRejectedValueOnce(Object.assign(new Error('relation missing'), { code: '42P01' }));
    const response = await rateLimitResponse(new Request('https://example.test'), 'test', 5);
    expect(response?.status).toBe(503);
    expect(errorLog).toHaveBeenCalledWith('Rate limiter unavailable: database table api_rate_limits is missing.');
    expect(infoLog).toHaveBeenCalledWith('[DEV] Table api_rate_limits absente : exécute npm run db:migrate');
  });
});
