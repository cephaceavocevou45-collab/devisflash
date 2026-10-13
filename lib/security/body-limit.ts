export type BoundedBodyResult =
  | { ok: true; body: Uint8Array }
  | { ok: false; status: 400 | 413; error: string };

/** Read a request stream incrementally and stop as soon as the hard byte limit is crossed. */
export async function readBodyAtMost(request: Request, maxBytes: number): Promise<BoundedBodyResult> {
  const declared = request.headers.get('content-length');
  let declaredLength: number | null = null;
  if (declared !== null) {
    declaredLength = Number(declared);
    if (!Number.isSafeInteger(declaredLength) || declaredLength < 0) return { ok: false, status: 400, error: 'Content-Length invalide.' };
    if (declaredLength > maxBytes) return { ok: false, status: 413, error: 'Fichier trop volumineux.' };
  }
  if (!request.body) return { ok: false, status: 400, error: 'Corps de requête manquant.' };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { ok: false, status: 413, error: 'Fichier trop volumineux.' };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: 'Corps de requête illisible.' };
  } finally {
    reader.releaseLock();
  }
  if (declaredLength !== null && declaredLength !== total) return { ok: false, status: 400, error: 'Content-Length incompatible avec le corps reçu.' };
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return { ok: true, body };
}
