'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Copy, ShieldCheck } from 'lucide-react';

type FormState = { publicKey: string; privateKey: string; secretKey: string; webhookSecret: string; sandbox: boolean };

export default function PaymentSettingsPage() {
  const [form, setForm] = useState<FormState>({ publicKey: '', privateKey: '', secretKey: '', webhookSecret: '', sandbox: true });
  const [configured, setConfigured] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    fetch('/api/merchant-account').then(async (response) => {
      const data = await response.json();
      if (response.ok) { setConfigured(data.configured); setWebhookUrl(data.webhookUrl); }
    }).catch(() => undefined);
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/merchant-account', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setConfigured(true);
      setForm({ publicKey: '', privateKey: '', secretKey: '', webhookSecret: '', sandbox: true });
      setMessage('Compte marchand et secret webhook enregistrés de manière sécurisée.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Enregistrement impossible.'); }
    finally { setBusy(false); }
  }

  async function copyWebhookUrl() {
    try { await navigator.clipboard.writeText(webhookUrl); setMessage('URL du webhook copiée.'); }
    catch { setMessage('Copie impossible. Sélectionnez et copiez l’URL affichée.'); }
  }

  return <main className="df-wrap py-9">
    <Link className="mb-5 inline-flex items-center gap-2 text-xs text-slate-500" href="/dashboard"><ArrowLeft size={14}/>Retour au tableau de bord</Link>
    <section className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-soft sm:p-9">
      <span className="df-eyebrow">PAIEMENT CLIENT</span>
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight">Recevoir vos paiements Mobile Money</h1>
      <p className="mt-2 text-sm leading-6 text-slate-500">Reliez votre compte marchand KKiaPay. Les paiements reçus sur vos documents seront versés sur ce compte, puis confirmés par un webhook même si le client ferme sa page.</p>
      <div className="my-5 flex gap-3 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-xs leading-5 text-emerald-800"><ShieldCheck className="mt-0.5 shrink-0" size={17}/><span>Les clés et le secret webhook sont chiffrés côté serveur. Dans votre tableau de bord KKiaPay, créez un webhook vers l’URL ci-dessous, sélectionnez les événements de succès et d’échec, puis saisissez ici le même hash secret.</span></div>
      <div className="mb-5 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <span className="df-eyebrow">URL DE NOTIFICATION À ENREGISTRER CHEZ KKIAPAY</span>
        <div className="mt-2 flex items-center gap-2"><code className="min-w-0 flex-1 break-all text-[11px] text-slate-700">{webhookUrl || 'Chargement de l’URL…'}</code><button type="button" onClick={copyWebhookUrl} disabled={!webhookUrl} className="df-btn df-outline shrink-0 px-3"><Copy size={13}/>Copier</button></div>
      </div>
      <form className="grid gap-4" onSubmit={save}>
        <label className="df-field">Clé publique<input autoComplete="off" required value={form.publicKey} onChange={e=>setForm(v=>({...v,publicKey:e.target.value}))} placeholder={configured?'Saisissez une nouvelle clé pour remplacer la clé enregistrée':'Votre clé publique KKiaPay'}/></label>
        <label className="df-field">Clé privée<input autoComplete="new-password" type="password" required value={form.privateKey} onChange={e=>setForm(v=>({...v,privateKey:e.target.value}))} placeholder="Clé privée KKiaPay"/></label>
        <label className="df-field">Clé secrète API<input autoComplete="new-password" type="password" required value={form.secretKey} onChange={e=>setForm(v=>({...v,secretKey:e.target.value}))} placeholder="Clé secrète de l’API KKiaPay"/></label>
        <label className="df-field">Hash secret du webhook KKiaPay<input autoComplete="new-password" type="password" required minLength={16} value={form.webhookSecret} onChange={e=>setForm(v=>({...v,webhookSecret:e.target.value}))} placeholder="Secret défini lors de la création du webhook"/><small className="text-[10px] text-slate-400">Ce secret est différent de la clé secrète API.</small></label>
        <label className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm"><input type="checkbox" checked={form.sandbox} onChange={e=>setForm(v=>({...v,sandbox:e.target.checked}))}/>Utiliser l’environnement Sandbox (recommandé pour les tests)</label>
        <button disabled={busy} className="df-btn df-primary w-full">{busy?'Enregistrement sécurisé…':'Enregistrer mon compte marchand'}</button>
      </form>
      {message&&<p role="status" className={`mt-4 rounded-lg p-3 text-sm ${message.includes('sécurisé')||message.includes('copiée')?'bg-emerald-50 text-emerald-700':'bg-rose-50 text-rose-700'}`}>{message}</p>}
      {configured&&<p className="mt-4 flex items-center gap-2 text-xs font-semibold text-emerald-700"><CheckCircle2 size={14}/>Un compte marchand est configuré.</p>}
      <p className="mt-6 text-xs leading-5 text-slate-400">Le serveur exige également la clé de chiffrement des secrets. Un webhook signé est revérifié auprès de KKiaPay avant toute mise à jour ou délivrance de reçu.</p>
    </section>
  </main>;
}
