// Calendar helpers on ISO date strings (no time zones involved: a financial date is a calendar day).
import type { ISODate } from "./types";

const pad = (n: number) => String(n).padStart(2, "0");

export const isoOf = (d: Date): ISODate => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Today in Israel, regardless of the server's time zone. */
export function todayISO(now: Date = new Date(), timeZone = "Asia/Jerusalem"): ISODate {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export const monthKey = (d: ISODate) => d.slice(0, 7); // "YYYY-MM"
export const monthStart = (d: ISODate): ISODate => `${d.slice(0, 7)}-01`;

export function daysInMonth(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
export const monthEnd = (d: ISODate): ISODate => `${d.slice(0, 7)}-${pad(daysInMonth(d.slice(0, 7)))}`;

export function addMonths(ym: string, n: number): string {
  let [y, m] = ym.slice(0, 7).split("-").map(Number);
  m += n;
  y += Math.floor((m - 1) / 12);
  m = (((m - 1) % 12) + 12) % 12 + 1;
  return `${y}-${pad(m)}`;
}

export function addDays(d: ISODate, n: number): ISODate {
  const [y, m, day] = d.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, day + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function diffDays(a: ISODate, b: ISODate): number {
  const ta = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
  const tb = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
  return Math.round((tb - ta) / 86_400_000);
}

export function monthsBetween(a: string, b: string): number {
  const [y1, m1] = a.slice(0, 7).split("-").map(Number);
  const [y2, m2] = b.slice(0, 7).split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

/** Months (YYYY-MM) from a to b inclusive. */
export function monthRange(a: string, b: string): string[] {
  const out: string[] = [];
  for (let m = a.slice(0, 7); m <= b.slice(0, 7) && out.length < 600; m = addMonths(m, 1)) out.push(m);
  return out;
}

export const isValidISO = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z")) &&
  Number(s.slice(8, 10)) <= daysInMonth(s.slice(0, 7));

export type PeriodKey = "month" | "3m" | "6m" | "12m" | "custom";
export interface Period { key: PeriodKey; from: ISODate; to: ISODate; months: string[]; label: string }

export function resolvePeriod(key: PeriodKey, today: ISODate, custom?: { from?: string; to?: string }): Period {
  const cur = monthKey(today);
  const make = (n: number, label: string): Period => {
    const first = addMonths(cur, -(n - 1));
    return { key, from: `${first}-01`, to: today, months: monthRange(first, cur), label };
  };
  switch (key) {
    case "3m": return make(3, "3 חודשים");
    case "6m": return make(6, "חצי שנה");
    case "12m": return make(12, "שנה");
    case "custom": {
      let from = custom?.from && isValidISO(custom.from) ? custom.from : `${cur}-01`;
      let to = custom?.to && isValidISO(custom.to) ? custom.to : today;
      if (from > to) [from, to] = [to, from];
      return { key, from, to, months: monthRange(from, to), label: "טווח מותאם" };
    }
    default: return make(1, "החודש");
  }
}

const monthFmt = new Intl.DateTimeFormat("he-IL", { month: "long", year: "numeric", timeZone: "UTC" });
const monthShortFmt = new Intl.DateTimeFormat("he-IL", { month: "short", timeZone: "UTC" });
const dayFmt = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dayShortFmt = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "short", timeZone: "UTC" });
const weekdayFmt = new Intl.DateTimeFormat("he-IL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const toDate = (d: string) => new Date(`${d.length === 7 ? d + "-01" : d}T00:00:00Z`);

export const fmtMonth = (ym: string) => monthFmt.format(toDate(ym));
export const fmtMonthShort = (ym: string) => monthShortFmt.format(toDate(ym));
export const fmtDate = (d: ISODate) => dayFmt.format(toDate(d));
export const fmtDateShort = (d: ISODate) => dayShortFmt.format(toDate(d));
export const fmtWeekday = (d: ISODate) => weekdayFmt.format(toDate(d));
