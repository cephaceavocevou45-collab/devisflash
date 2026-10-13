'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, LockKeyhole, Mail, ShieldCheck, Sparkles, UserRound, Zap } from 'lucide-react';
import { getSupabaseBrowser } from '@/lib/supabase/browser';

type AuthMode='login'|'signup'|'forgot'|'reset';
const copy={
  login:{eyebrow:'BON RETOUR',title:'Ravi de vous revoir.',description:'Connectez-vous pour retrouver vos devis et continuer à gérer votre activité.',button:'Se connecter'},
  signup:{eyebrow:'VOTRE ESPACE PROFESSIONNEL',title:'Créez votre compte.',description:'En quelques secondes, préparez des devis élégants et retrouvez tous vos documents au même endroit.',button:'Créer mon compte'},
  forgot:{eyebrow:'RÉINITIALISATION',title:'Mot de passe oublié ?',description:'Indiquez votre adresse e-mail. Nous vous enverrons un lien sécurisé pour choisir un nouveau mot de passe.',button:'Envoyer le lien'},
  reset:{eyebrow:'SÉCURITÉ DU COMPTE',title:'Choisissez un nouveau mot de passe.',description:'Utilisez un mot de passe unique d’au moins 8 caractères.',button:'Enregistrer le mot de passe'},
};

export function AuthForm({mode}:{mode:AuthMode}){
  const router=useRouter();const [email,setEmail]=useState('');const [name,setName]=useState('');const [password,setPassword]=useState('');const [confirm,setConfirm]=useState('');const [showPassword,setShowPassword]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [success,setSuccess]=useState('');const [authConfigured,setAuthConfigured]=useState(true);
  useEffect(()=>{if(!getSupabaseBrowser()){setAuthConfigured(false);setError('Supabase n’est pas configuré pour cette application. Renseignez NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_ANON_KEY dans .env.local, puis redémarrez le serveur. Vous trouverez ces valeurs dans Supabase : Paramètres du projet → API.');}},[]);
  const text=copy[mode];
  async function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault();setError('');setSuccess('');
    if(mode==='signup'&&password.length<8){setError('Votre mot de passe doit contenir au moins 8 caractères.');return;}
    if((mode==='signup'||mode==='reset')&&password!==confirm){setError('Les deux mots de passe ne correspondent pas.');return;}
    const supabase=getSupabaseBrowser();if(!supabase){setError('Supabase n’est pas configuré. Renseignez NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_ANON_KEY dans .env.local, puis redémarrez le serveur.');return;}
    setBusy(true);
    try{
      if(mode==='signup'){
        const {data,error}=await supabase.auth.signUp({email,password,options:{data:{full_name:name.trim()},emailRedirectTo:`${location.origin}/auth/callback?next=/dashboard`}});
        if(error)throw error;
        if(data.session){router.replace('/dashboard');router.refresh();return;}
        setSuccess('Votre compte est créé. Consultez votre boîte e-mail pour confirmer votre adresse et activer votre espace.');
      }else if(mode==='login'){
        const {error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error;const requested=new URLSearchParams(location.search).get('next');let destination='/dashboard';if(requested?.startsWith('/')){const target=new URL(requested,location.origin);if(target.origin===location.origin)destination=`${target.pathname}${target.search}${target.hash}`;}router.replace(destination);router.refresh();return;
      }else if(mode==='forgot'){
        const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:`${location.origin}/auth/callback?next=/reset-password`});if(error)throw error;setSuccess('Si un compte correspond à cette adresse, un lien de réinitialisation vient de vous être envoyé. Pensez à vérifier vos courriers indésirables.');
      }else{
        const {error}=await supabase.auth.updateUser({password});if(error)throw error;setSuccess('Votre mot de passe a été mis à jour. Vous pouvez maintenant accéder à votre espace.');
      }
    }catch(err){const message=err instanceof Error?err.message:'';const normalized=message.toLowerCase();setError(normalized.includes('invalid login credentials')||normalized.includes('user not found')||normalized.includes('invalid credentials')?'Adresse e-mail ou mot de passe incorrect. Si vous n’avez pas encore de compte, créez-en un.':normalized.includes('user already registered')?'Cette adresse e-mail possède déjà un compte. Connectez-vous.':message||'Une erreur est survenue. Réessayez dans un instant.');}
    finally{setBusy(false);}
  }
  return <main className="df-auth-page"><div className="df-auth-card">
    <aside className="df-auth-aside"><Link href="/" className="df-auth-logo"><span><Zap size={21} fill="white"/></span>DEVISFLASH</Link><div className="df-auth-aside-copy"><span className="df-auth-kicker"><Sparkles size={14}/>VOTRE ACTIVITÉ, EN MIEUX</span><h1>Le professionnalisme<br/>en quelques clics.</h1><p>Créez, partagez et retrouvez vos devis, proformas et reçus depuis un seul espace simple et sécurisé.</p><div className="df-auth-benefits"><span><CheckCircle2 size={16}/>Documents prêts en quelques instants</span><span><CheckCircle2 size={16}/>Aperçu PDF en direct</span><span><ShieldCheck size={16}/>Vos documents restent privés</span></div></div><div className="df-auth-aside-foot">Un outil pensé pour les entrepreneurs d’ici.</div><div className="df-auth-decor df-auth-decor-one"/><div className="df-auth-decor df-auth-decor-two"/></aside>
    <section className="df-auth-content"><Link href="/" className="df-auth-back"><ArrowLeft size={14}/>Retour à l’accueil</Link><div className="df-auth-form-wrap"><div className="df-auth-heading"><span>{text.eyebrow}</span><h2>{text.title}</h2><p>{text.description}</p></div>
      {success?<div className="df-auth-success"><span><CheckCircle2 size={23}/></span><b>Tout est prêt pour la suite.</b><p>{success}</p>{mode==='reset'?<Link href="/login" className="df-btn df-primary w-full">Aller à la connexion<ArrowRight size={15}/></Link>:<Link href={mode==='signup'?'/login':'/login'} className="df-btn df-outline w-full">Retour à la connexion</Link>}</div>:
      <form className="df-auth-form" onSubmit={submit}>
        {mode==='signup'&&<label className="df-auth-label">Nom complet<div className="df-auth-input"><UserRound size={16}/><input autoComplete="name" value={name} onChange={e=>setName(e.target.value)} placeholder="Votre nom" required/></div></label>}
        {mode!=='reset'&&<label className="df-auth-label">Adresse e-mail<div className="df-auth-input"><Mail size={16}/><input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="vous@entreprise.com" required/></div></label>}
        {(mode==='login'||mode==='signup'||mode==='reset')&&<label className="df-auth-label">{mode==='reset'?'Nouveau mot de passe':'Mot de passe'}<div className="df-auth-input"><LockKeyhole size={16}/><input type={showPassword?'text':'password'} autoComplete={mode==='login'?'current-password':mode==='signup'?'new-password':'new-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="8 caractères minimum" minLength={mode==='login'?1:8} required/><button type="button" aria-label={showPassword?'Masquer le mot de passe':'Afficher le mot de passe'} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={16}/>:<Eye size={16}/>}</button></div></label>}
        {(mode==='signup'||mode==='reset')&&<label className="df-auth-label">Confirmer le mot de passe<div className="df-auth-input"><KeyRound size={16}/><input type={showPassword?'text':'password'} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} placeholder="Répétez votre mot de passe" minLength={8} required/></div></label>}
        {mode==='login'&&<div className="df-auth-forgot"><Link href="/forgot-password">Mot de passe oublié ?</Link></div>}
        {error&&<div role="alert" className="df-auth-alert">{error}</div>}
        <button disabled={busy||!authConfigured} className="df-btn df-primary df-auth-submit" type="submit">{busy?'Veuillez patienter…':text.button}<ArrowRight size={15}/></button>
        {mode==='signup'&&<p className="df-auth-terms">En créant un compte, vous acceptez de recevoir les e-mails nécessaires à la confirmation et à la sécurité de votre espace.</p>}
      </form>}
      {mode==='login'&&<p className="df-auth-switch">Vous n’avez pas encore de compte ? <Link href="/signup">Créer un compte</Link></p>}
      {mode==='signup'&&<p className="df-auth-switch">Vous avez déjà un compte ? <Link href="/login">Se connecter</Link></p>}
      {mode==='forgot'&&<p className="df-auth-switch">Vous vous souvenez de votre mot de passe ? <Link href="/login">Se connecter</Link></p>}
      {mode==='reset'&&<p className="df-auth-switch">Le lien ne fonctionne plus ? <Link href="/forgot-password">Demander un nouveau lien</Link></p>}
    </div><div className="df-auth-content-foot">© {new Date().getFullYear()} DEVISFLASH · Créé par Macevo</div></section>
  </div></main>
}
