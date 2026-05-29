/** Escape a cell for CSV (RFC-style quoting). */
export function csvEscape(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function csvLine(cells) {
  return cells.map(csvEscape).join(',');
}
