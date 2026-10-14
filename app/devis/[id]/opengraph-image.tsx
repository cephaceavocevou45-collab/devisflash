import { ImageResponse } from 'next/og';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { getPublicDocument } from '@/lib/data/access';

export const runtime = 'nodejs';
export const alt = 'Document professionnel partage via DEVISFLASH';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function PublicDocumentImage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = /^[0-9a-f-]{36}$/i.test(id) ? await getPublicDocument(id) : null;
  if (!row) return new Response('Document indisponible', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const div = (style: Record<string, string | number>, ...children: ReactNode[]) => createElement('div', { style }, ...children);
  const response = new ImageResponse(div(
    { width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc', fontFamily: 'Arial' },
    div({ width: 980, height: 460, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 58, background: 'white', border: '1px solid #e8ebf1', borderRadius: 32, boxShadow: '0 24px 70px #0f172a18' },
      div({ fontSize: 25, fontWeight: 800, color: '#4f46e5' }, 'DEVISFLASH'),
      div({ marginTop: 45, fontSize: 56, lineHeight: 1.1, fontWeight: 800, color: '#0f172a' }, 'Un document vous a ete partage'),
      div({ marginTop: 24, fontSize: 26, color: '#64748b' }, 'Devis · Proforma · Recu'),
      div({ marginTop: 40, fontSize: 20, fontWeight: 700, color: '#4f46e5' }, 'Consulter en toute simplicite')),
  ), size);
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
