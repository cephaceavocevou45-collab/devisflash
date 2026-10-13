import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth-session';
import { rateLimitResponse } from '@/lib/rate-limit';
import { putLogo } from '@/lib/storage/r2';
import { sameOriginError } from '@/lib/security/origin';
import { readBodyAtMost } from '@/lib/security/body-limit';

export const runtime = 'nodejs';
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const MAX_MULTIPART_BYTES = MAX_LOGO_BYTES + 64 * 1024;

function validImage(bytes: Uint8Array, type: string) {
  if (type === 'image/png') return bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
  if (type === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === 'image/webp') return bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  return false;
}

export async function POST(request: Request) {
  const originError = sameOriginError(request);
  if (originError) return originError;
  const session = await getAuthSession();
  if (!session?.user) return NextResponse.json({ error: 'Connectez-vous pour envoyer un logo.' }, { status: 401 });
  const limited = await rateLimitResponse(request, 'logo-upload', 10);
  if (limited) return limited;
  const contentType = request.headers.get('content-type') || '';
  if (!/^multipart\/form-data\s*;/i.test(contentType)) return NextResponse.json({ error: 'Format multipart invalide.' }, { status: 415 });
  const bounded = await readBodyAtMost(request, MAX_MULTIPART_BYTES);
  if (!bounded.ok) return NextResponse.json({ error: bounded.error }, { status: bounded.status });
  const formBody = Uint8Array.from(bounded.body).buffer;
  const form = await new Response(formBody, { headers: { 'content-type': contentType } }).formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'Fichier invalide.' }, { status: 400 });
  if (file.size < 1 || file.size > MAX_LOGO_BYTES) return NextResponse.json({ error: 'Le logo doit peser moins de 2 Mo.' }, { status: 413 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!validImage(bytes, file.type)) return NextResponse.json({ error: 'Le logo doit être une image PNG, JPEG ou WebP valide.' }, { status: 415 });
  const extension = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp';
  const key = `logos/${session.user.id}/${randomUUID()}.${extension}`;
  try {
    await putLogo(key, Buffer.from(bytes), file.type);
    return NextResponse.json({ key: `r2:${key}` }, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ error: 'Stockage R2 indisponible.' }, { status: 503 }); }
}
