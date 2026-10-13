import type { Metadata } from 'next';
import './globals.css';
import './legal.css';
import { TopNav } from '@/components/TopNav';
import { SiteFooter } from '@/components/SiteFooter';
export const metadata: Metadata = { metadataBase: process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL) : undefined, title: 'DEVISFLASH — Vos devis en quelques instants', description: 'Créez des devis, proformas et reçus professionnels, téléchargez-les en PDF et partagez-les avec vos clients.', openGraph: { type: 'website', locale: 'fr_BJ', siteName: 'DEVISFLASH', title: 'DEVISFLASH — Vos devis en quelques instants', description: 'Créez et partagez des devis, proformas et reçus professionnels en quelques instants.' } };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="fr"><body><TopNav />{children}<SiteFooter /></body></html>;
}
