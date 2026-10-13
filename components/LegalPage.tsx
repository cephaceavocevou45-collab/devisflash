import type { ReactNode } from 'react';

export function LegalPage({ title, updated = '[date de mise à jour à compléter]', children }: { title: string; updated?: string; children: ReactNode }) {
  return <main className="df-legal-wrap">
    <header className="df-legal-heading"><span className="df-eyebrow">DEVISFLASH · INFORMATIONS LÉGALES</span><h1>{title}</h1><p>Dernière mise à jour : {updated}</p></header>
    <article className="df-legal-content">{children}</article>
    <p className="df-legal-notice">Modèle à compléter et à faire vérifier avant publication. Les champs entre crochets nécessitent vos informations réelles.</p>
  </main>;
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return <section><h2>{title}</h2>{children}</section>;
}
