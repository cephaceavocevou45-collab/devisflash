export function calculatePaymentSuccessRate(succeeded: number, failed: number, pendingAtLeastThirtyMinutes: number): number | null {
  const denominator = succeeded + failed + pendingAtLeastThirtyMinutes;
  return denominator > 0 ? Math.round((succeeded / denominator) * 1000) / 10 : null;
}
