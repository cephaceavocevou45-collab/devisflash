import type { Metadata } from 'next';
import { PublicDocument } from '@/components/PublicDocument';
import { getPublicDocument } from '@/lib/data/access';
import { calculate, money, type InvoiceDocument } from '@/lib/types';
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const row = /^[0-9a-f-]{36}$/i.test(id) ? await getPublicDocument(id) : null;
  const doc = row?.payload as InvoiceDocument | undefined;
  if (!doc) return { title: 'Document partagé — DEVISFLASH', description: 'Consultez le document professionnel partagé avec vous sur DEVISFLASH.' };
  const title = `${doc.type === 'Facture' ? 'Proforma' : doc.type} de ${doc.business.name || 'votre prestataire'} — DEVISFLASH`;
  const description = `${doc.type === 'Facture' ? 'Proforma' : doc.type} destiné à ${doc.client.name || 'votre entreprise'} · ${money(calculate(doc).totalTTC)} · Document partagé via DEVISFLASH.`;
  return { title, description, openGraph: { type: 'website', locale: 'fr_BJ', siteName: 'DEVISFLASH', title, description }, twitter: { card: 'summary_large_image', title, description } };
}
export default async function PublicPage({params}:{params:Promise<{id:string}>}){const {id}=await params;return <PublicDocument id={id}/>}
