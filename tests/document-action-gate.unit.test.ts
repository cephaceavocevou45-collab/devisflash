import { describe, expect, it, vi } from 'vitest';
import { runDocumentActionAfterPayment, type DocumentPaymentState } from '@/lib/document-action-gate';

describe('actions du document protégées par le paiement serveur', () => {
  it.each(['pending', 'failed', 'cancelled'] satisfies DocumentPaymentState[])(
    'ne télécharge, ne copie et ne partage pas lorsque le paiement est %s',
    async (paymentState) => {
      const download = vi.fn();
      const copy = vi.fn();
      const share = vi.fn();

      expect(await runDocumentActionAfterPayment(paymentState, download)).toBe(false);
      expect(await runDocumentActionAfterPayment(paymentState, copy)).toBe(false);
      expect(await runDocumentActionAfterPayment(paymentState, share)).toBe(false);
      expect(download).not.toHaveBeenCalled();
      expect(copy).not.toHaveBeenCalled();
      expect(share).not.toHaveBeenCalled();
    },
  );

  it('exécute chacune des actions après la confirmation serveur du paiement', async () => {
    const download = vi.fn();
    const copy = vi.fn();
    const share = vi.fn();

    expect(await runDocumentActionAfterPayment('confirmed', download)).toBe(true);
    expect(await runDocumentActionAfterPayment('confirmed', copy)).toBe(true);
    expect(await runDocumentActionAfterPayment('confirmed', share)).toBe(true);
    expect(download).toHaveBeenCalledOnce();
    expect(copy).toHaveBeenCalledOnce();
    expect(share).toHaveBeenCalledOnce();
  });
});
