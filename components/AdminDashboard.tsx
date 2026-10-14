'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Activity, ArrowDownToLine, ArrowLeft, Check, Clock3, FileText, LogOut, RefreshCw, ShieldCheck, Users, Zap } from 'lucide-react';
import { authClient } from '@/lib/auth-client';
import { AdminPaymentsPanel } from '@/components/AdminPaymentsPanel';
import { AdminWebhookPanel } from '@/components/AdminWebhookPanel';
import { AdminUsersPanel } from '@/components/AdminUsersPanel';

type AdminPeriodMetrics={revenueXof:number;documentsCreated:number;documentsUnlocked:number;newUsers:number};
type AdminPayload={stats:{users:number;documents:number;pending:number;paid:number};metrics:{periods:{day:AdminPeriodMetrics;week:AdminPeriodMetrics;month:AdminPeriodMetrics};paymentSuccess:{succeeded:number;failed:number;stalePending:number;ratePercent:number|null}};recentUsers:Array<{id:string;email:string;createdAt:string;lastSignInAt:string|null}>;recentDocuments:Array<{id:string;ownerId:string;ownerEmail:string;businessName:string;clientName:string;type:string;status:string;isPublic:boolean;updatedAt:string}>};
const dateLabel=(value:string|null)=>value?new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'short',year:'numeric'}).format(new Date(value)):'Jamais';
const xofLabel=(value:number)=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'XOF',maximumFractionDigits:0}).format(value);
const safeCsv=(value:string|number)=>{const text=String(value);return `"${(/^[\s]*[=+@-]/.test(text)?`'${text}`:text).replaceAll('"','""')}"`;};

export function AdminDashboard(){
  const router=useRouter();const [data,setData]=useState<AdminPayload|null>(null);const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const load=useCallback(async()=>{setLoading(true);setError('');try{const response=await fetch('/api/admin/overview',{cache:'no-store'});const body=await response.json();if(!response.ok){if(response.status===401){router.replace('/login?next=/admin');return;}throw new Error(body.error||'Le chargement a échoué.');}setData(body as AdminPayload);}catch(err){setError(err instanceof Error?err.message:'Impossible de joindre le serveur.');}finally{setLoading(false);}},[router]);
  useEffect(()=>{void load();},[load]);
  const metrics=data?.metrics;
  async function signOut(){setBusy(true);const {error}=await authClient.signOut();setBusy(false);if(error){setError('La déconnexion a échoué. Réessayez.');return;}router.replace('/login');router.refresh();}
  function exportCsv(){if(!data)return;const rows=[['Type','Référence','Entreprise','Client','E-mail du compte','Statut','Date de mise à jour'],...data.recentDocuments.map(d=>['Document',d.id,d.businessName,d.clientName,d.ownerEmail,d.status,d.updatedAt]),[],['Type','ID utilisateur','E-mail','Compte créé','Dernière connexion'],...data.recentUsers.map(u=>['Compte',u.id,u.email,u.createdAt,u.lastSignInAt||'Jamais'])];const csv='\uFEFF'+rows.map(row=>row.map(value=>safeCsv(value??'')).join(';')).join('\r\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});const href=URL.createObjectURL(blob);const anchor=document.createElement('a');anchor.href=href;anchor.download=`devisflash-admin-${new Date().toISOString().slice(0,10)}.csv`;anchor.click();URL.revokeObjectURL(href);}
  return <main className="df-admin-page"><header className="df-admin-top"><Link href="/" className="df-brand"><span className="df-brand-icon"><Zap size={19} fill="white"/></span><span>DEVISFLASH <small>ADMIN</small></span></Link><div><span className="df-admin-secure"><ShieldCheck size={15}/>Espace sécurisé</span><button className="df-btn df-outline df-small" onClick={signOut} disabled={busy}><LogOut size={14}/>{busy?'Déconnexion…':'Se déconnecter'}</button></div></header>
    <section className="df-admin-content"><div className="df-admin-heading"><div><Link className="df-admin-back" href="/dashboard"><ArrowLeft size={13}/>Retour aux documents</Link><span className="df-eyebrow">ESPACE PRIVÉ · AVOCEVOU M. CEPHACE</span><h1>Administration</h1><p>Vue d’ensemble des comptes et documents DEVISFLASH.</p></div><div className="df-admin-actions"><button onClick={()=>void load()} disabled={loading} className="df-btn df-outline"><RefreshCw size={14} className={loading?'animate-spin':''}/>Actualiser</button><button onClick={exportCsv} disabled={!data||loading} className="df-btn df-primary"><ArrowDownToLine size={14}/>Exporter l’aperçu CSV</button></div></div>
      {error&&<div role="alert" className="df-admin-alert"><ShieldCheck size={18}/><div><b>Accès indisponible</b><p>{error}</p></div></div>}
      <div className="df-admin-kpis">
        <article><span className="df-admin-kpi-icon violet"><Zap size={18}/></span><small>Revenus DEVISFLASH · déblocages</small><div className="df-admin-metric-periods"><div><small>Aujourd’hui</small><b>{loading?'—':xofLabel(metrics?.periods.day.revenueXof??0)}</b></div><div><small>Cette semaine</small><b>{loading?'—':xofLabel(metrics?.periods.week.revenueXof??0)}</b></div><div><small>Ce mois</small><b>{loading?'—':xofLabel(metrics?.periods.month.revenueXof??0)}</b></div></div></article>
        <article><span className="df-admin-kpi-icon blue"><FileText size={18}/></span><small>Documents créés / débloqués</small><div className="df-admin-metric-periods"><div><small>Aujourd’hui</small><b>{loading?'—':`${metrics?.periods.day.documentsCreated??0} / ${metrics?.periods.day.documentsUnlocked??0}`}</b></div><div><small>Cette semaine</small><b>{loading?'—':`${metrics?.periods.week.documentsCreated??0} / ${metrics?.periods.week.documentsUnlocked??0}`}</b></div><div><small>Ce mois</small><b>{loading?'—':`${metrics?.periods.month.documentsCreated??0} / ${metrics?.periods.month.documentsUnlocked??0}`}</b></div></div></article>
        <article><span className="df-admin-kpi-icon orange"><Users size={18}/></span><small>Nouveaux utilisateurs</small><div className="df-admin-metric-periods"><div><small>Aujourd’hui</small><b>{loading?'—':metrics?.periods.day.newUsers??0}</b></div><div><small>Cette semaine</small><b>{loading?'—':metrics?.periods.week.newUsers??0}</b></div><div><small>Ce mois</small><b>{loading?'—':metrics?.periods.month.newUsers??0}</b></div></div></article>
        <article><span className="df-admin-kpi-icon green"><Check size={18}/></span><small>Réussite des paiements ce mois</small><b className="df-admin-rate-value">{loading?'—':metrics?.paymentSuccess.ratePercent===null||!metrics?'—':`${metrics.paymentSuccess.ratePercent}%`}</b><p className="df-admin-rate-definition">Réussis ÷ (réussis + échoués + attentes de 30 min ou plus). Les attentes de moins de 30 min sont exclues.</p></article>
      </div>
      <AdminPaymentsPanel/><AdminWebhookPanel/><AdminUsersPanel/><footer className="df-admin-footer">DEVISFLASH · Administration <span>Développé par AVOCEVOU M. Cephace</span></footer>
    </section>
  </main>
}
