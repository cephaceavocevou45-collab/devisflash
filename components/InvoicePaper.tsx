import { forwardRef, useEffect, useState } from 'react';
import Image from 'next/image';
import QRCode from 'qrcode';
import { calculate, InvoiceDocument, money } from '@/lib/types';
function dateLabel(value:string){if(!value)return '—';return new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'long',year:'numeric'}).format(new Date(`${value}T12:00:00`));}
function logoSource(value:string,documentId:string){return value.startsWith('r2:')?`/api/logos/${documentId}`:value;}
export const InvoicePaper=forwardRef<HTMLElement,{document:InvoiceDocument;id?:string;qrUrl?:string}>(({document:d,id,qrUrl},ref)=>{
  const [qr,setQr]=useState('');
  useEffect(()=>{let active=true;if(!qrUrl){setQr('');return;}QRCode.toDataURL(qrUrl,{width:144,margin:1,color:{dark:'#11172f',light:'#ffffff'}}).then(value=>{if(active)setQr(value)}).catch(()=>{if(active)setQr('')});return()=>{active=false};},[qrUrl]);
  const t=calculate(d);
  return <article id={id} ref={ref as React.Ref<HTMLElement>} className="df-paper">
    <div className="df-paper-top"><div className="df-paper-company"><span className="df-monogram">{d.business.logo?<Image src={logoSource(d.business.logo,d.id)} alt="Logo" width={31} height={31} unoptimized/>:(d.business.name||'D').slice(0,2).toUpperCase()}</span><span><b>{d.business.name||'Votre entreprise'}</b><small>{d.business.address||'Adresse de l’entreprise'}</small></span></div><span className="df-doc-tag">{d.type.toUpperCase()}</span></div>
    <div className="df-paper-rule"/><div className="df-doc-meta"><div><span>DOCUMENT</span><h2>{d.type.toUpperCase()} N° {d.id.slice(0,8).toUpperCase()}</h2></div><div className="text-right"><span>DATE D’ÉMISSION</span><div className="mt-1 text-[9px] font-bold">{dateLabel(d.date)}</div></div></div>
    <div className="df-parties"><div className="df-party"><span>ÉMIS PAR</span><b>{d.business.name||'Votre entreprise'}</b>{d.business.phone&&<small>{d.business.phone}</small>}{d.business.ifu&&<small>IFU : {d.business.ifu}</small>}</div><div className="df-party"><span>DESTINATAIRE</span><b>{d.client.name||'Votre client'}</b>{d.client.phone&&<small>{d.client.phone}</small>}</div></div>
    <div className="df-table-head"><span>DÉSIGNATION</span><span>QTÉ</span><span>PRIX UNIT.</span><span>TOTAL</span></div>
    {d.items.map(line=><div className="df-line" key={line.id}><span>{line.description||'Prestation'}</span><span>{line.quantity}</span><span>{money(line.unitPrice)}</span><span>{money(line.quantity*line.unitPrice)}</span></div>)}
    <div className="df-paper-bottom"><div className="df-note"><b>NOTES & CONDITIONS</b><p>{d.notes||'Merci pour votre confiance.'}</p>{d.paymentTerms&&<p>Conditions de paiement : {d.paymentTerms}</p>}</div><div className="df-totals"><div className="df-total-row"><span>Sous-total HT</span><b>{money(t.subtotal)}</b></div><div className="df-total-row"><span>Remise</span><b>− {money(t.discount)}</b></div><div className="df-total-row"><span>Total HT</span><b>{money(t.totalHT)}</b></div><div className="df-total-row"><span>TVA ({d.taxPercent}%)</span><b>{money(t.tax)}</b></div><div className="df-total-row"><span>Livraison</span><b>{money(d.deliveryFee)}</b></div><div className="df-total-row df-grand"><span>Total TTC</span><b>{money(t.totalTTC)}</b></div><div className="df-total-row"><span>Avance payée</span><b>{money(t.advance)}</b></div><div className="df-total-row"><span>Reste à payer</span><b>{money(t.balance)}</b></div></div></div>
    {qr&&<div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2"><div className="text-right"><b className="block text-[7px] tracking-wide text-slate-600">SCANNER POUR CONSULTER</b><small className="text-[6px] text-slate-400">Paiement & reçu en ligne</small></div><Image src={qr} alt="QR code de consultation et paiement sécurisé" width={52} height={52} unoptimized/></div>}
    <div className="df-paper-thanks">Merci de votre confiance ✦</div><div className="df-paper-foot"><span>Généré avec DEVISFLASH</span><span>{d.id.slice(0,8).toUpperCase()}</span></div>
  </article>
});
InvoicePaper.displayName='InvoicePaper';
