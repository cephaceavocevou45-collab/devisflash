export type DocumentPaymentState = 'confirmed' | 'pending' | 'failed' | 'cancelled';

/** Runs a protected document action only after the server has confirmed entitlement. */
export async function runDocumentActionAfterPayment(
  paymentState: DocumentPaymentState,
  action: () => void | Promise<void>,
): Promise<boolean> {
  if (paymentState !== 'confirmed') return false;
  await action();
  return true;
}
