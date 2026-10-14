import { NextResponse } from 'next/server';
import { getPublicDocument, getSuccessfulCustomerReceipts, approvePublicQuote } from '@/lib/data/access';
import { rateLimitResponse } from '@/lib/rate-limit';
import type { InvoiceDocument } from '@/lib/types';
import { sameOriginError } from '@/lib/security/origin';

export const runtime = 'nodejs';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = await rateLimitResponse(request, 'public-document-read', 60);
  if (limited) return limited;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Document indisponible' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const row = await getPublicDocument(id);
  if (!row) return NextResponse.json({ error: 'Document indisponible' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const receipts = await getSuccessfulCustomerReceipts(id);
  const payload = row.payload as InvoiceDocument;
  const publicPayload: InvoiceDocument = {
    ...payload,
    business: { ...payload.business, phone: '' },
    client: { ...payload.client, phone: '' },
    notes: '',
  };
  return NextResponse.json({ document: { ...publicPayload, type: payload.type === 'Facture' ? 'Proforma' : payload.type, id: row.id, status: row.status, isPublic: true }, receipts }, { headers: { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=60' } });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const originError = sameOriginError(request);
  if (originError) return originError;
  const limited = await rateLimitResponse(request, 'public-quote-approval', 8);
  if (limited) return limited;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Devis introuvable ou déjà fermé.' }, { status: 404 });
  try {
    const approved = await approvePublicQuote(id);
    if (!approved) return NextResponse.json({ error: 'Devis introuvable ou déjà fermé.' }, { status: 404 });
    return NextResponse.json({ ok: true, status: 'Approuvé' });
  } catch { return NextResponse.json({ error: 'Approbation non disponible.' }, { status: 503 }); }
}
