'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, Zap } from 'lucide-react';

export function SiteFooter(){
  const pathname=usePathname();
  if(pathname==='/dashboard'||pathname==='/admin') return null;
  return <footer className="df-site-footer"><div className="df-footer-main">
    <div className="df-footer-brand-col"><Link className="df-brand" href="/"><span className="df-brand-icon"><Zap size={19} fill="white"/></span><span>DEVISFLASH</span></Link><p>Des devis professionnels, prêts en quelques instants. Concentrez-vous sur votre métier, DEVISFLASH s’occupe du document.</p><span className="df-footer-promise"><i/>Simple · Rapide · Professionnel</span></div>
    <div className="df-footer-col"><b>Découvrir</b><Link href="/#how">Comment ça marche</Link><Link href="/#benefits">Fonctionnalités</Link><Link href="/signup?next=%2Fcreate">Créer un devis</Link></div>
    <div className="df-footer-col"><b>Votre espace</b><Link href="/login">Se connecter</Link><Link href="/signup">Créer un compte</Link><Link href="/dashboard">Mes documents</Link></div>
    <div className="df-footer-col"><b>Informations légales</b><Link href="/cgu">Conditions générales d’utilisation</Link><Link href="/confidentialite">Confidentialité</Link><Link href="/mentions-legales">Mentions légales</Link><Link href="/remboursement">Remboursement</Link></div>
    <div className="df-footer-col"><b>Nous contacter</b><a href="mailto:cephacemacevo@gmail.com">cephacemacevo@gmail.com</a><a href="https://wa.me/2290157179683" target="_blank" rel="noreferrer">WhatsApp · +229 01 57 17 96 83</a><small>AVOCEVOU M. Cephace · Développeur</small></div>
    <Link className="df-footer-cta" href="/signup"><span><b>Prêt à gagner du temps ?</b><small>Créez votre premier document gratuitement.</small></span><span className="df-footer-cta-icon"><ArrowUpRight size={18}/></span></Link>
  </div><div className="df-footer-bottom"><span>© {new Date().getFullYear()} DEVISFLASH · Développé par AVOCEVOU M. Cephace</span><span>Fait pour les entrepreneurs d’ici.</span></div></footer>
}
