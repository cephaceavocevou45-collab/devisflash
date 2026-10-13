import { describe, expect, it } from 'vitest';
import { calculate, emptyDocument } from '../lib/types';

function documentWith(items: Array<{ quantity: number; unitPrice: number }>) {
  const doc = emptyDocument();
  doc.items = items.map((item, index) => ({ ...item, id: `line-${index}`, description: 'Service' }));
  return doc;
}

describe('calculs des devis/proformas/reçus', () => {
  it('calcule HT, remise, TVA, avance et reste à payer', () => {
    const doc = documentWith([{ quantity: 2, unitPrice: 1000 }, { quantity: 1, unitPrice: 500 }]);
    doc.discountPercent = 10;
    doc.taxPercent = 18;
    doc.deliveryFee = 100;
    doc.advancePaid = 500;
    expect(calculate(doc)).toEqual({ subtotal: 2500, discount: 250, totalHT: 2250, tax: 405, totalTTC: 2755, advance: 500, balance: 2255 });
  });

  it('retourne zéro pour quantité nulle et ignore les nombres non finis/négatifs', () => {
    const doc = documentWith([{ quantity: 0, unitPrice: 500 }, { quantity: Number.NaN, unitPrice: 900 }, { quantity: 3, unitPrice: -40 }]);
    doc.deliveryFee = -200;
    doc.advancePaid = -1;
    expect(calculate(doc)).toEqual({ subtotal: 0, discount: 0, totalHT: 0, tax: 0, totalTTC: 0, advance: 0, balance: 0 });
  });

  it('une remise de 100 % annule le HT et la TVA, sans effacer la livraison', () => {
    const doc = documentWith([{ quantity: 2, unitPrice: 1250 }]);
    doc.discountPercent = 100;
    doc.taxPercent = 18;
    doc.deliveryFee = 300;
    doc.advancePaid = 500;
    expect(calculate(doc)).toEqual({ subtotal: 2500, discount: 2500, totalHT: 0, tax: 0, totalTTC: 300, advance: 300, balance: 0 });
  });

  it('conserve les calculs décimaux avant l’arrondi d’affichage', () => {
    const doc = documentWith([{ quantity: 1.5, unitPrice: 10.25 }]);
    doc.discountPercent = 12.5;
    doc.taxPercent = 18;
    doc.advancePaid = 1.2;
    const totals = calculate(doc);
    expect(totals.subtotal).toBeCloseTo(15.375);
    expect(totals.discount).toBeCloseTo(1.921875);
    expect(totals.totalHT).toBeCloseTo(13.453125);
    expect(totals.tax).toBeCloseTo(2.4215625);
    expect(totals.totalTTC).toBeCloseTo(15.8746875);
    expect(totals.advance).toBeCloseTo(1.2);
    expect(totals.balance).toBeCloseTo(14.6746875);
  });

  it('borne remise, TVA et avance à des valeurs cohérentes', () => {
    const doc = documentWith([{ quantity: 1, unitPrice: 100 }]);
    doc.discountPercent = 250;
    doc.taxPercent = 120;
    doc.advancePaid = 10_000;
    expect(calculate(doc)).toEqual({ subtotal: 100, discount: 100, totalHT: 0, tax: 0, totalTTC: 0, advance: 0, balance: 0 });
  });
});
