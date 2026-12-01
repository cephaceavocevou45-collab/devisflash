import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth-session';
import { deleteOwnedDocument, listOwnedDocuments, saveDraft } from '@/lib/data/access';
import { sameOriginError } from '@/lib/security/origin';
import { rateLimitResponse } from '@/lib/rate-limit';
import type { InvoiceDocument } from '@/lib/types';

export const runtime = 'nodejs';

export async function GET() {
  if (!process.env.DATABASE_URL) return NextResponse.json({ error: 'Base de données non configurée.' }, { status: 503 });
  const session = await getAuthSession();
  if (!session?.user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
  try {
    const rows = await listOwnedDocuments(session.user.id);
    const documents = rows.map((row) => ({ ...(row.payload as InvoiceDocument), id: row.id, status: row.status, isPublic: row.isPublic, updatedAt: row.updatedAt.toISOString() }));
    return NextResponse.json({ documents }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return NextResponse.json({ error: 'Impossible de charger les documents.' }, { status: 500 }); }
}

export async function POST(request: Request) {
  const originError = sameOriginError(request);
  if (originError) return originError;
  const limited = await rateLimitResponse(request, 'documents-write', 30);
  if (limited) return limited;
  if (!process.env.DATABASE_URL) return NextResponse.json({ error: 'Base de données non configurée.' }, { status: 503 });
  const session = await getAuthSession();
  if (!session?.user) return NextResponse.json({ error: 'Connexion requise pour synchroniser vos documents.' }, { status: 401 });
  const input = await request.json().catch(() => null) as InvoiceDocument | null;
  if (!input || typeof input.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.id)
    || typeof input.business?.name !== 'string' || !input.business.name.trim()
    || typeof input.client?.name !== 'string' || !Array.isArray(input.items)
    || input.items.length < 1 || input.items.length > 100) {
    return NextResponse.json({ error: 'Champs du document manquants ou invalides.' }, { status: 400 });
  }
  if (input.type === 'Facture' && (!input.business.address?.trim() || !input.business.ifu?.trim()
    || !input.client.address?.trim() || !input.client.ifu?.trim()
    || input.items.some(item => !item || !['A', 'B', 'C', 'D', 'E'].includes(item.taxGroup || '')))) {
    return NextResponse.json({ error: 'Une facture à normaliser doit contenir les adresses et IFU du vendeur et de l’acheteur, et un groupe de taxation valide sur chaque ligne.' }, { status: 400 });
  }
  if (input.items.some((item) => !item || typeof item.description !== 'string'
    || !Number.isFinite(item.quantity) || item.quantity < 0 || item.quantity > 1_000_000
    || !Number.isFinite(item.unitPrice) || item.unitPrice < 0 || item.unitPrice > 1_000_000_000)) {
    return NextResponse.json({ error: 'Une ligne du document est invalide.' }, { status: 400 });
  }
  try {
    const result = await saveDraft(session.user.id, input);
    if (result.kind === 'suspended') return NextResponse.json({ error: 'Votre compte est suspendu. Contactez l’administration.' }, { status: 403 });
    if (result.kind === 'published') return NextResponse.json({ error: 'Ce document est déjà publié. Dupliquez-le pour créer une nouvelle version.' }, { status: 409 });
    if (result.kind === 'conflict') return NextResponse.json({ error: 'Cet identifiant de document est déjà utilisé.' }, { status: 409 });
    return NextResponse.json({ ok: true, id: result.id });
  } catch { return NextResponse.json({ error: 'Impossible d’enregistrer le brouillon.' }, { status: 500 }); }
}

export async function DELETE(request: Request) {
  const originError = sameOriginError(request);
  if (originError) return originError;
  const limited = await rateLimitResponse(request, 'documents-write', 30);
  if (limited) return limited;
  if (!process.env.DATABASE_URL) return NextResponse.json({ error: 'Base de données non configurée.' }, { status: 503 });
  const session = await getAuthSession();
  if (!session?.user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
  const id = new URL(request.url).searchParams.get('id');
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Identifiant invalide.' }, { status: 400 });
  try {
    const deleted = await deleteOwnedDocument(id, session.user.id);
    if (!deleted) return NextResponse.json({ error: 'Document introuvable.' }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch { return NextResponse.json({ error: 'Suppression impossible.' }, { status: 500 }); }
}
