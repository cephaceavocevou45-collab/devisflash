import type { Metadata } from 'next';
import { LegalPage, LegalSection } from '@/components/LegalPage';
export const metadata: Metadata = { title: 'Mentions légales — DEVISFLASH' };
export default function MentionsLegalesPage() { return <LegalPage title="Mentions légales">
  <LegalSection title="Éditeur"><p>Éditeur : <b>AVOCEVOU M. Cephace</b> · Statut juridique : [entreprise individuelle / société et forme à compléter] · Adresse : [adresse complète au Bénin] · IFU : [à compléter] · RCCM : [à compléter si applicable].</p><p>Téléphone et WhatsApp : +229 01 57 17 96 83 · Courriel : <a href="mailto:cephacemacevo@gmail.com">cephacemacevo@gmail.com</a>.</p></LegalSection>
  <LegalSection title="Direction de la publication"><p>Directeur de la publication : AVOCEVOU M. Cephace · Contact : <a href="mailto:cephacemacevo@gmail.com">cephacemacevo@gmail.com</a>.</p></LegalSection>
  <LegalSection title="Hébergement et prestataires"><p>Application : [nom, adresse et coordonnées de l’hébergeur à compléter, notamment Vercel]. Base de données : Neon (PostgreSQL), région [à compléter]. Stockage des logos : Cloudflare R2, région ou emplacement [à compléter]. Envoi des e-mails : Resend. Paiement : KKiaPay, selon les informations légales disponibles auprès de ce prestataire : [adresse et contact à vérifier].</p></LegalSection>
  <LegalSection title="Propriété intellectuelle"><p>Les textes, marques, éléments graphiques et logiciels de DEVISFLASH sont protégés par les règles applicables. Toute reproduction non autorisée est interdite. Les documents créés par les utilisateurs restent sous leur responsabilité et leurs droits.</p></LegalSection>
  <LegalSection title="Conformité des documents"><p>DEVISFLASH permet de préparer des devis, proformas et reçus. La conformité DGI/MECeF est en cours de validation ; le service ne doit pas être présenté comme certifié ou agréé sans validation officielle.</p></LegalSection>
</LegalPage>; }
