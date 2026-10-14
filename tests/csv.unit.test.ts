import { describe, expect, it } from 'vitest';
import { safeCsvCell, toCsv } from '@/lib/csv';

describe('CSV safety', () => {
  it.each(['=1+1', '+cmd', '-2+3', '@SUM(A1:A2)'])('prefixes spreadsheet formula %s', (value) => {
    expect(safeCsvCell(value)).toBe(`"'${value}"`);
  });

  it('quotes separators and doubles embedded quotes', () => {
    expect(safeCsvCell('Doe, "Jean"')).toBe('"Doe, ""Jean"""');
  });

  it('keeps safe fields and emits CRLF delimited rows', () => {
    expect(toCsv(['email', 'amount'], [['client@example.test', 4500]])).toBe('"email","amount"\r\n"client@example.test","4500"');
  });
});
