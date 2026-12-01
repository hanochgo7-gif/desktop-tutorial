import { toBase } from "./engine";
import type { Dataset } from "./types";

/** Monthly-equivalent totals of active recurring income and expense, in ILS (weekly ×52/12, yearly ÷12). */
export function recurringMonthlyTotals(ds: Dataset, today = new Date().toISOString().slice(0, 10)) {
  let income = 0, expense = 0;
  for (const r of ds.recurring) {
    if (!r.active || r.type === "transfer") continue;
    const acc = ds.accounts.find((a) => a.id === r.accountId);
    const base = toBase(ds, r.amountMinor, acc?.currency ?? "ILS", today).baseMinor;
    const perMonth = r.frequency === "monthly" ? base / r.intervalCount : r.frequency === "weekly" ? (base * 52) / 12 / r.intervalCount : base / 12 / r.intervalCount;
    if (r.type === "income") income += perMonth; else expense += perMonth;
  }
  return { income: Math.round(income), expense: Math.round(expense) };
}
