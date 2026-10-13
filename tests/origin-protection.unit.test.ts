import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import { sameOriginError } from '@/lib/security/origin';

describe('authenticated mutation origin checks', () => {
  beforeEach(() => vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://devisflash.example/app'));

  it('allows only an exact matching HTTP origin', () => {
    expect(sameOriginError(new Request('https://devisflash.example/api/documents', { method: 'POST', headers: { origin: 'https://devisflash.example' } }))).toBeNull();
  });

  it.each(['https://attacker.example', 'https://devisflash.example.attacker.example', 'https://devisflash.example/'])('rejects a mismatching or malformed Origin: %s', (origin) => {
    const response = sameOriginError(new Request('https://devisflash.example/api/documents', { method: 'POST', headers: { origin } }));
    expect(response?.status).toBe(403);
  });

  it('rejects missing Origin and fails closed when the public site origin is not configured', () => {
    expect(sameOriginError(new Request('https://devisflash.example/api/documents', { method: 'POST' }))?.status).toBe(403);
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
    expect(sameOriginError(new Request('https://devisflash.example/api/documents', { method: 'POST', headers: { origin: 'https://devisflash.example' } }))?.status).toBe(503);
  });
});
