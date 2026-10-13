import { ImageResponse } from 'next/og';
export const runtime = 'edge';
export const alt = 'Document professionnel partagé via DEVISFLASH';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export default function PublicDocumentImage() { return new ImageResponse(<div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc', fontFamily: 'Arial' }}><div style={{ width: 980, height: 460, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 58, background: 'white', border: '1px solid #e8ebf1', borderRadius: 32, boxShadow: '0 24px 70px #0f172a18' }}><div style={{ fontSize: 25, fontWeight: 800, color: '#4f46e5' }}>DEVISFLASH</div><div style={{ marginTop: 45, fontSize: 56, lineHeight: 1.1, fontWeight: 800, color: '#0f172a' }}>Un document vous a été partagé</div><div style={{ marginTop: 24, fontSize: 26, color: '#64748b' }}>Devis · Proforma · Reçu</div><div style={{ marginTop: 40, fontSize: 20, fontWeight: 700, color: '#4f46e5' }}>Consulter en toute simplicité</div></div></div>, size); }
