const q = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // guard against spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};
export const toCsv = (rows: unknown[][]) => "﻿" + rows.map((r) => r.map(q).join(",")).join("\r\n");
export const decimal = (minor: number | null | undefined) => (minor == null ? "" : (minor / 100).toFixed(2));
