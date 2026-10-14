const BUSINESS_TIME_ZONE = 'Africa/Porto-Novo';
const PORTO_NOVO_UTC_OFFSET_MS = 60 * 60 * 1000;

export type AdminPeriodStarts = { day: Date; week: Date; month: Date };

export function isAdminDateFilter(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

export function portoNovoDateStart(value: string): Date {
  if (!isAdminDateFilter(value)) throw new RangeError('Invalid Porto-Novo calendar date.');
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day) - PORTO_NOVO_UTC_OFFSET_MS);
}

export function nextPortoNovoDateStart(value: string): Date {
  if (!isAdminDateFilter(value)) throw new RangeError('Invalid Porto-Novo calendar date.');
  const [year, month, day] = value.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return portoNovoDateStart(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`);
}

/** Returns calendar-period starts in Africa/Porto-Novo, represented as UTC instants. */
export function getAdminPeriodStarts(now: Date): AdminPeriodStarts {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const year = Number(values.year);
  const month = Number(values.month);
  const day = Number(values.day);
  const localMidnightUtc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d) - PORTO_NOVO_UTC_OFFSET_MS);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const daysSinceMonday = (weekday + 6) % 7;

  return {
    day: localMidnightUtc(year, month, day),
    week: localMidnightUtc(year, month, day - daysSinceMonday),
    month: localMidnightUtc(year, month, 1),
  };
}
