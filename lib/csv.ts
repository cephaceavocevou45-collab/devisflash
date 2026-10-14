/** Escape spreadsheet formula prefixes before RFC-4180 style CSV quoting. */
export function safeCsvCell(value: unknown) {
  let text = value == null ? '' : value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(headers: string[], rows: unknown[][]) {
  return [headers, ...rows].map((row) => row.map(safeCsvCell).join(',')).join('\r\n');
}
