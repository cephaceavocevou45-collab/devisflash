import type { Metadata } from 'next';
import { createElement } from 'react';
import { PublicDocument } from '@/components/PublicDocument';
import { getPublicDocument } from '@/lib/data/access';
import { calculate, money, type InvoiceDocument } from '@/lib/types';

const unavailableMetadata: Metadata = {
  title: 'Document indisponible',
  description: '',
  robots: { index: false, follow: false },
  openGraph: { title: 'Document indisponible', description: '', type: 'website', siteName: 'DEVISFLASH' },
  twitter: { card: 'summary', title: 'Document indisponible', description: '' },
};

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const row = /^[0-9a-f-]{36}$/i.test(id) ? await getPublicDocument(id) : null;
  const doc = row?.payload as InvoiceDocument | undefined;
  if (!doc) return unavailableMetadata;
  const title = `${doc.type === 'Facture' ? 'Proforma' : doc.type} de ${doc.business.name || 'votre prestataire'} — DEVISFLASH`;
  const description = `${doc.type === 'Facture' ? 'Proforma' : doc.type} destiné à ${doc.client.name || 'votre entreprise'} · ${money(calculate(doc).totalTTC)} · Document partagé via DEVISFLASH.`;
  return { title, description, openGraph: { type: 'website', locale: 'fr_BJ', siteName: 'DEVISFLASH', title, description }, twitter: { card: 'summary_large_image', title, description } };
}

export default async function PublicPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return createElement(PublicDocument, { id });
}
