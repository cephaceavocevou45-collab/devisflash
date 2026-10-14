import { describe, expect, it } from 'vitest';
import { calculatePaymentSuccessRate } from '@/lib/admin-metrics';

describe('admin payment success rate', () => {
  it('uses successful payments over successes, failures and stale pending intents', () => {
    expect(calculatePaymentSuccessRate(8, 1, 1)).toBe(80);
  });

  it('returns null if the period has no resolved or stale payment intents', () => {
    expect(calculatePaymentSuccessRate(0, 0, 0)).toBeNull();
  });
});
