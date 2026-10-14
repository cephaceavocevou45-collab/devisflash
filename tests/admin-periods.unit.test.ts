import { describe, expect, it } from 'vitest';
import { getAdminPeriodStarts } from '@/lib/admin-periods';

describe('admin reporting periods in Africa/Porto-Novo', () => {
  it('uses the Porto-Novo calendar date across a UTC date boundary', () => {
    const starts = getAdminPeriodStarts(new Date('2026-10-13T23:30:00.000Z'));
    expect(starts.day.toISOString()).toBe('2026-10-13T23:00:00.000Z');
    expect(starts.week.toISOString()).toBe('2026-10-11T23:00:00.000Z');
    expect(starts.month.toISOString()).toBe('2026-09-30T23:00:00.000Z');
  });

  it('starts the reporting week on Monday at local midnight', () => {
    const starts = getAdminPeriodStarts(new Date('2026-10-18T12:00:00.000Z'));
    expect(starts.day.toISOString()).toBe('2026-10-17T23:00:00.000Z');
    expect(starts.week.toISOString()).toBe('2026-10-11T23:00:00.000Z');
  });
});
