'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, FilePlus2, Menu, X, Zap } from 'lucide-react';
import { useState } from 'react';

export function TopNav() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  if (pathname === '/dashboard'||pathname==='/admin') return null;
  return <header className="df-header"><div className="df-header-inner">
    <Link className="df-brand" href="/" aria-label="DEVISFLASH — accueil"><span className="df-brand-icon"><Zap size={20} fill="white"/></span><span>DEVISFLASH</span></Link>
    <nav className={`df-nav ${menuOpen?'df-nav-open':''}`} aria-label="Navigation principale"><Link onClick={()=>setMenuOpen(false)} href="/#how">Comment ça marche</Link><Link onClick={()=>setMenuOpen(false)} href="/#benefits">Fonctionnalités</Link><Link onClick={()=>setMenuOpen(false)} href="/dashboard">Mes documents</Link><div className="df-mobile-links"><Link href="/login">Se connecter</Link><Link href="/signup">Créer un compte</Link></div></nav>
    <div className="df-actions"><Link className="df-btn df-outline df-small df-login-link" href="/login">Se connecter</Link><Link className="df-btn df-primary df-small" href="/signup"><FilePlus2 size={14}/>Essayer gratuitement<ArrowRight size={13}/></Link></div>
    <button type="button" className="df-menu-toggle" aria-label={menuOpen?'Fermer le menu':'Ouvrir le menu'} aria-expanded={menuOpen} onClick={()=>setMenuOpen(v=>!v)}>{menuOpen?<X size={20}/>:<Menu size={20}/>}</button>
  </div></header>;
}
