import { describe, expect, it } from 'vitest';

import { readBodyAtMost } from '@/lib/security/body-limit';

describe('bounded request body reader', () => {
  it('rejects a declared Content-Length over the limit without reading the stream', async () => {
    let bodyReads = 0;
    const request = { headers: new Headers({ 'content-length': '100' }), get body() { bodyReads++; return null; } } as unknown as Request;
    const result = await readBodyAtMost(request, 10);
    expect(result).toMatchObject({ ok: false, status: 413 });
    expect(bodyReads).toBe(0);
  });

  it('stops a chunked stream once the hard limit is exceeded', async () => {
    let cancelled = false;
    const request = new Request('https://devisflash.example/upload', {
      method: 'POST',
      body: new ReadableStream({
        start(controller) { controller.enqueue(new Uint8Array(6)); controller.enqueue(new Uint8Array(6)); },
        cancel() { cancelled = true; },
      }),
      duplex: 'half',
    } as RequestInit & { duplex: 'half' });
    const result = await readBodyAtMost(request, 10);
    expect(result).toMatchObject({ ok: false, status: 413 });
    expect(cancelled).toBe(true);
  });

  it('accepts a body at the limit and rejects a mismatched declared length', async () => {
    const exact = await readBodyAtMost(new Request('https://devisflash.example/upload', { method: 'POST', body: new Uint8Array([1, 2, 3]) }), 3);
    expect(exact).toMatchObject({ ok: true, body: new Uint8Array([1, 2, 3]) });

    const mismatched = new Request('https://devisflash.example/upload', {
      method: 'POST',
      headers: { 'content-length': '2' },
      body: new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([1, 2, 3])); controller.close(); } }),
      duplex: 'half',
    } as RequestInit & { duplex: 'half' });
    expect(await readBodyAtMost(mismatched, 10)).toMatchObject({ ok: false, status: 400 });
  });
});
