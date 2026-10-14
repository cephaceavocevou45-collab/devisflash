import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth-session';
import { getOwnedDocument, hasDocumentEntitlement } from '@/lib/data/access';
import type { InvoiceDocument } from '@/lib/types';

export const runtime = 'nodejs';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getAuthSession();
  if (!session?.user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Document introuvable.' }, { status: 404 });
  const row = await getOwnedDocument(id, session.user.id);
  if (!row) return NextResponse.json({ error: 'Document introuvable.' }, { status: 404 });
  if (row.isPublic) return NextResponse.json({ error: 'Ce document est déjà publié. Dupliquez-le pour créer une nouvelle version.' }, { status: 409 });
  const entitlement = await hasDocumentEntitlement(id, session.user.id);
  return NextResponse.json({ document: { ...(row.payload as InvoiceDocument), id: row.id, status: row.status, isPublic: false }, unlocked: Boolean(entitlement) }, { headers: { 'Cache-Control': 'private, no-store' } });
}
