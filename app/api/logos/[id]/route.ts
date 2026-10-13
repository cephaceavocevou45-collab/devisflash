import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth-session';
import { getOwnedDocument, getPublicDocument } from '@/lib/data/access';
import { getLogo } from '@/lib/storage/r2';

export const runtime = 'nodejs';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  const session = await getAuthSession();
  const own = session?.user ? await getOwnedDocument(id, session.user.id) : null;
  const row = own || await getPublicDocument(id);
  if (!row) return new Response(null, { status: 404 });
  const stored = (row.payload as { business?: { logo?: string } }).business?.logo || '';
  const prefix = `r2:logos/${row.ownerId}/`;
  if (!stored.startsWith(prefix)) return new Response(null, { status: 404 });
  try {
    const object = await getLogo(stored.slice(3));
    if (!object.Body) return new Response(null, { status: 404 });
    const bytes = await object.Body.transformToByteArray();
    if (bytes.byteLength > 2 * 1024 * 1024) return new Response(null, { status: 413 });
    return new NextResponse(Buffer.from(bytes), { headers: { 'Content-Type': object.ContentType || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': row.isPublic ? 'public, max-age=3600' : 'private, no-store' } });
  } catch { return new Response(null, { status: 404 }); }
}
