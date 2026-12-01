export type MecefTaxGroup = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
export type InvoiceLine = { id: string; description: string; quantity: number; unitPrice: number; taxGroup?: MecefTaxGroup };
export type InvoiceDocument = {
  id: string;
  type: 'Devis' | 'Proforma' | 'Reçu' | 'Facture';
  date: string;
  business: { name: string; phone: string; address: string; ifu: string; logo: string };
  client: { name: string; phone: string; address?: string; ifu?: string };
  items: InvoiceLine[];
  discountPercent: number;
  taxPercent: number;
  deliveryFee: number;
  advancePaid: number;
  notes: string;
  paymentTerms: string;
  status: 'Brouillon' | 'En attente' | 'Approuvé' | 'Payé';
  createdAt: string;
  updatedAt: string;
  isPublic: boolean;
};
export const emptyDocument = (): InvoiceDocument => ({
  id: 'draft',
  type: 'Devis', date: new Date().toISOString().slice(0, 10),
  business: { name: '', phone: '', address: '', ifu: '', logo: '' },
  client: { name: '', phone: '', address: '', ifu: '' }, items: [{ id: `line-${Date.now()}`, description: '', quantity: 1, unitPrice: 0 }],
  discountPercent: 0, taxPercent: 0, deliveryFee: 0, advancePaid: 0, notes: '', paymentTerms: '',
  status: 'Brouillon', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), isPublic: false,
});
export function calculate(doc: InvoiceDocument) {
  const subtotal = doc.items.reduce((sum, line) => {
    const quantity = Number.isFinite(line.quantity) ? Math.max(0, line.quantity) : 0;
    const unitPrice = Number.isFinite(line.unitPrice) ? Math.max(0, line.unitPrice) : 0;
    return sum + quantity * unitPrice;
  }, 0);
  const discount = subtotal * Math.min(100, Math.max(0, doc.discountPercent)) / 100;
  const totalHT = Math.max(0, subtotal - discount);
  const tax = doc.type === 'Facture'
    ? doc.items.reduce((sum, line) => {
      const base = Math.max(0, line.quantity) * Math.max(0, line.unitPrice) * (1 - Math.min(100, Math.max(0, doc.discountPercent)) / 100);
      const rate = line.taxGroup === 'B' || line.taxGroup === 'D' ? 18 : line.taxGroup === 'E' ? Math.min(100, Math.max(0, doc.taxPercent)) : 0;
      return sum + base * rate / 100;
    }, 0)
    : totalHT * Math.min(100, Math.max(0, doc.taxPercent)) / 100;
  const totalTTC = totalHT + tax + Math.max(0, doc.deliveryFee);
  const advance = Math.min(totalTTC, Math.max(0, doc.advancePaid));
  return { subtotal, discount, totalHT, tax, totalTTC, advance, balance: totalTTC - advance };
}
export const money = (value: number) => `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(value))} FCFA`;
