import { forwardRef, useEffect, useState } from 'react';
import Image from 'next/image';
import QRCode from 'qrcode';
import { calculate, InvoiceDocument, money } from '@/lib/types';

function dateLabel(value: string) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date(`${value}T12:00:00`));
}

function logoSource(value: string, documentId: string) {
  return value.startsWith('r2:') ? `/api/logos/${documentId}` : value;
}

export const InvoicePaper = forwardRef<HTMLElement, { document: InvoiceDocument; id?: string; qrUrl?: string }>(({ document: d, id, qrUrl }, ref) => {
  const [qr, setQr] = useState('');
  useEffect(() => {
    let active = true;
    if (!qrUrl) { setQr(''); return; }
    QRCode.toDataURL(qrUrl, { width: 144, margin: 1, color: { dark: '#11172f', light: '#ffffff' } })
      .then(value => { if (active) setQr(value); })
      .catch(() => { if (active) setQr(''); });
    return () => { active = false; };
  }, [qrUrl]);

  const t = calculate(d);
  const preparingStandardInvoice = d.type === 'Facture';

  return <article id={id} ref={ref as React.Ref<HTMLElement>} className="df-paper">
    {preparingStandardInvoice && <div className="mb-3 rounded-md border-2 border-amber-500 bg-amber-50 px-3 py-2 text-center text-[9px] font-extrabold uppercase tracking-wide text-amber-900">
      Facture à normaliser — document non certifié par la DGI/MECeF
    </div>}
    <div className="df-paper-top"><div className="df-paper-company"><span className="df-monogram">{d.business.logo ? <Image src={logoSource(d.business.logo, d.id)} alt="Logo" width={31} height={31} unoptimized/> : (d.business.name || 'D').slice(0, 2).toUpperCase()}</span><span><b>{d.business.name || 'Votre entreprise'}</b><small>{d.business.address || 'Adresse de l’entreprise'}</small></span></div><span className="df-doc-tag">{preparingStandardInvoice ? 'FACTURE À NORMALISER' : d.type.toUpperCase()}</span></div>
    <div className="df-paper-rule"/><div className="df-doc-meta"><div><span>{preparingStandardInvoice ? 'RÉFÉRENCE INTERNE' : 'DOCUMENT'}</span><h2>{preparingStandardInvoice ? `PRÉPARATION ${d.id.slice(0, 8).toUpperCase()}` : `${d.type.toUpperCase()} N° ${d.id.slice(0, 8).toUpperCase()}`}</h2></div><div className="text-right"><span>{preparingStandardInvoice ? 'DATE DE PRÉPARATION' : 'DATE D’ÉMISSION'}</span><div className="mt-1 text-[9px] font-bold">{dateLabel(d.date)}</div></div></div>
    <div className="df-parties">
      <div className="df-party"><span>VENDEUR</span><b>{d.business.name || 'Votre entreprise'}</b>{d.business.address && <small>{d.business.address}</small>}{d.business.phone && <small>{d.business.phone}</small>}{d.business.ifu && <small>IFU : {d.business.ifu}</small>}</div>
      <div className="df-party"><span>ACHETEUR</span><b>{d.client.name || 'Votre client'}</b>{d.client.address && <small>{d.client.address}</small>}{d.client.phone && <small>{d.client.phone}</small>}{d.client.ifu && <small>IFU : {d.client.ifu}</small>}</div>
    </div>
    <div className="df-table-head" style={preparingStandardInvoice ? { gridTemplateColumns: 'minmax(65px,1fr) 27px 56px 32px 63px' } : undefined}><span>DÉSIGNATION</span><span>QTÉ</span><span>{preparingStandardInvoice ? 'GROUPE' : 'PRIX UNIT.'}</span>{preparingStandardInvoice && <span>PRIX UNIT.</span>}<span>TOTAL</span></div>
    {d.items.map(line => <div className="df-line" key={line.id} style={preparingStandardInvoice ? { gridTemplateColumns: 'minmax(65px,1fr) 27px 56px 32px 63px' } : undefined}><span>{line.description || 'Prestation'}</span><span>{line.quantity}</span>{preparingStandardInvoice ? <><span>{line.taxGroup || 'À choisir'}</span><span>{money(line.unitPrice)}</span></> : <span>{money(line.unitPrice)}</span>}<span>{money(line.quantity * line.unitPrice)}</span></div>)}
    <div className="df-paper-bottom"><div className="df-note"><b>NOTES & CONDITIONS</b><p>{d.notes || 'Merci pour votre confiance.'}</p>{d.paymentTerms && <p>Conditions de paiement : {d.paymentTerms}</p>}</div><div className="df-totals"><div className="df-total-row"><span>Sous-total HT</span><b>{money(t.subtotal)}</b></div><div className="df-total-row"><span>Remise</span><b>− {money(t.discount)}</b></div><div className="df-total-row"><span>Total HT</span><b>{money(t.totalHT)}</b></div><div className="df-total-row"><span>{preparingStandardInvoice ? 'Taxes estimatives par groupes' : `TVA (${d.taxPercent}%)`}</span><b>{money(t.tax)}</b></div><div className="df-total-row"><span>Livraison</span><b>{money(d.deliveryFee)}</b></div><div className="df-total-row df-grand"><span>{preparingStandardInvoice ? 'Total TTC estimatif' : 'Total TTC'}</span><b>{money(t.totalTTC)}</b></div><div className="df-total-row"><span>Avance payée</span><b>{money(t.advance)}</b></div><div className="df-total-row"><span>Reste à payer</span><b>{money(t.balance)}</b></div></div></div>
    {preparingStandardInvoice && <p className="mt-3 border-t border-amber-200 pt-2 text-center text-[8px] leading-4 text-amber-900">Le numéro d’ordre officiel, le NIM, la signature et le code électronique doivent être fournis par e-MECeF ou une MECeF autorisée. Ce document est une préparation et ne remplace pas la facture normalisée officielle.</p>}
    {qr && <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2"><div className="text-right"><b className="block text-[7px] tracking-wide text-slate-600">QR DE CONSULTATION CLIENT</b><small className="text-[6px] text-slate-400">Paiement et reçu en ligne</small></div><Image src={qr} alt="QR code de consultation client" width={52} height={52} unoptimized/></div>}
    <div className="df-paper-thanks">Merci de votre confiance ✦</div><div className="df-paper-foot"><span>Généré avec DEVISFLASH</span><span>{d.id.slice(0, 8).toUpperCase()}</span></div>
  </article>;
});

InvoicePaper.displayName = 'InvoicePaper';
