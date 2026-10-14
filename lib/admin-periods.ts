const BUSINESS_TIME_ZONE = 'Africa/Porto-Novo';
const PORTO_NOVO_UTC_OFFSET_MS = 60 * 60 * 1000;

export type AdminPeriodStarts = { day: Date; week: Date; month: Date };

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
