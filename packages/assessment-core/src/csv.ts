// Canonical CSV escaping with spreadsheet formula-injection neutralization.
// Shared across Campus API exports (replaces 5 duplicated copies).

const FORMULA_LEAD_RE = /^[=+\-@\t\r\n|]/;
const PURE_NUMBER_RE = /^-?\d+(?:\.\d+)?$/;

export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  // Keep valid numeric values (e.g. negative marks like -0.5) unprefixed while still neutralizing formulas.
  if (FORMULA_LEAD_RE.test(s) && !PURE_NUMBER_RE.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

export function toCsv(headers: readonly string[], rows: ReadonlyArray<ReadonlyArray<unknown>>): string {
  return [
    headers.map(csvCell).join(','),
    ...rows.map((row) => row.map(csvCell).join(',')),
  ].join('\r\n');
}
