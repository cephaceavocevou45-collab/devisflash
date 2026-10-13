import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const alt = 'DEVISFLASH — devis, proformas et reçus professionnels';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(<div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc', fontFamily: 'Arial', color: '#0f172a' }}>
    <div style={{ width: 1040, height: 500, borderRadius: 36, background: 'white', boxShadow: '0 24px 80px rgba(15,23,42,.12)', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 64, border: '1px solid #e8ebf1' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18, color: '#4f46e5', fontSize: 28, fontWeight: 800 }}><div style={{ width: 54, height: 54, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 15, background: '#4f46e5', color: 'white', fontSize: 36 }}>ϟ</div> DEVISFLASH</div>
      <div style={{ marginTop: 46, fontSize: 64, fontWeight: 800, letterSpacing: -3 }}>Un document, en quelques instants.</div>
      <div style={{ marginTop: 25, color: '#64748b', fontSize: 28 }}>Devis · Proformas · Reçus · Paiement sécurisé</div>
      <div style={{ marginTop: 48, color: '#4f46e5', fontSize: 22, fontWeight: 700 }}>Consulter un document partagé</div>
    </div>
  </div>, size);
}
