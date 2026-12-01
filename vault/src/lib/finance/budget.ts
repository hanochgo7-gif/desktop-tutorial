// Monthly budget: effective budgets (a month without its own budget inherits the latest earlier one),
// utilisation per category with 70/90/100% alert levels, and an explicitly-labelled end-of-month estimate.
import { addDays, addMonths, daysInMonth, diffDays, monthEnd, monthKey } from "./dates";
import { monthFlow } from "./engine";
import { mulDiv, sumMinor } from "./money";
import type { Category, Dataset, ISODate, RecurringTransaction } from "./types";

export type AlertLevel = "none" | "ok" | "warn70" | "warn90" | "over";

export function alertLevel(spent: number, budget: number): AlertLevel {
  if (budget <= 0) return spent > 0 ? "none" : "none";
  const u = spent / budget;
  if (spent > budget) return "over";
  if (u >= 0.9) return "warn90";
  if (u >= 0.7) return "warn70";
  return "ok";
}

export interface EffectiveBudgets {
  month: string; // YYYY-MM asked for
  sourceMonth: string | null; // where the numbers come from (same month, or inherited)
  inherited: boolean;
  totalMinor: number | null; // explicit overall budget, if set
  byCategory: Map<string, number>;
}

export function effectiveBudgets(ds: Pick<Dataset, "budgets">, ym: string): EffectiveBudgets {
  const months = [...new Set(ds.budgets.map((b) => b.month.slice(0, 7)))].filter((m) => m <= ym).sort();
  const source = months.length ? months[months.length - 1] : null;
  const byCategory = new Map<string, number>();
  let total: number | null = null;
  if (source) {
    for (const b of ds.budgets) {
      if (b.month.slice(0, 7) !== source) continue;
      if (b.categoryId) byCategory.set(b.categoryId, b.amountMinor);
      else total = b.amountMinor;
    }
  }
  return { month: ym, sourceMonth: source, inherited: !!source && source !== ym, totalMinor: total, byCategory };
}

export interface BudgetLine {
  category: Category;
  budgetMinor: number;
  spentMinor: number;
  remainingMinor: number;
  utilization: number | null;
  level: AlertLevel;
  prevSpentMinor: number;
  changeVsPrev: number | null; // relative change vs previous month (same span of days when month is in progress)
}

export const FORECAST_MIN_DAYS = 7;

export interface Forecast {
  /** Null until FORECAST_MIN_DAYS days of the month have passed: a pace from one or two days is noise. */
  projectedMinor: number | null;
  spentSoFarMinor: number;
  upcomingRecurringMinor: number;
  variableRatePerDayMinor: number;
  daysElapsed: number;
  daysInMonth: number;
  isEstimate: true;
}

export interface BudgetReport {
  month: string;
  budgets: EffectiveBudgets;
  lines: BudgetLine[];
  unbudgeted: { category: Category; spentMinor: number }[];
  totalBudgetMinor: number;
  totalSpentMinor: number; // all consumer spending in the month
  /** What the total budget is compared with: all spending when an overall budget is set, otherwise only the
   *  spending in categories that have a budget (comparing everything with a partial budget would mislead). */
  comparedSpentMinor: number;
  comparesAll: boolean;
  unbudgetedSpentMinor: number;
  totalLevel: AlertLevel;
  forecast: Forecast | null; // only for the month in progress
}

/** Occurrences of a recurring schedule within [from, to]. Mirrors the SQL materializer (month-end anchoring). */
export function occurrencesBetween(r: RecurringTransaction, from: ISODate, to: ISODate, max = 400): ISODate[] {
  const out: ISODate[] = [];
  const anchor = Number(r.startDate.slice(8, 10));
  let d = r.nextDate;
  for (let i = 0; i < max && d <= to && (!r.endDate || d <= r.endDate); i++) {
    if (d >= from) out.push(d);
    if (r.frequency === "weekly") d = addDays(d, 7 * r.intervalCount);
    else {
      const ym = addMonths(d.slice(0, 7), r.frequency === "monthly" ? r.intervalCount : 12 * r.intervalCount);
      const day = Math.min(anchor, daysInMonth(ym));
      d = `${ym}-${String(day).padStart(2, "0")}`;
    }
  }
  return out;
}

export function budgetReport(ds: Dataset, ym: string, today: ISODate): BudgetReport {
  const eff = effectiveBudgets(ds, ym);
  const inProgress = monthKey(today) === ym;
  const flow = monthFlow(ds, ym, inProgress ? today : undefined);
  const prevYm = addMonths(ym, -1);
  // compare like with like: in a month in progress, the previous month up to the same day
  const prevUpTo = inProgress ? `${prevYm}-${String(Math.min(Number(today.slice(8, 10)), daysInMonth(prevYm))).padStart(2, "0")}` : undefined;
  const prev = monthFlow(ds, prevYm, prevUpTo);
  const expenseCats = ds.categories.filter((c) => c.kind === "expense" && !c.parentId);

  const lines: BudgetLine[] = [];
  const unbudgeted: BudgetReport["unbudgeted"] = [];
  for (const c of expenseCats) {
    const spent = flow.byCategory.get(c.id) ?? 0;
    const budget = eff.byCategory.get(c.id);
    const prevSpent = prev.byCategory.get(c.id) ?? 0;
    if (budget != null) {
      lines.push({
        category: c, budgetMinor: budget, spentMinor: spent, remainingMinor: budget - spent,
        utilization: budget > 0 ? spent / budget : null, level: alertLevel(spent, budget),
        prevSpentMinor: prevSpent, changeVsPrev: prevSpent > 0 ? (spent - prevSpent) / prevSpent : null,
      });
    } else if (spent !== 0) unbudgeted.push({ category: c, spentMinor: spent });
  }
  lines.sort((a, b) => (b.utilization ?? 0) - (a.utilization ?? 0));
  const categoriesTotal = sumMinor(lines.map((l) => l.budgetMinor));
  const totalBudget = eff.totalMinor ?? categoriesTotal;
  const totalSpent = flow.expenseMinor;
  const budgetedSpent = sumMinor(lines.map((l) => l.spentMinor));
  const comparesAll = eff.totalMinor != null;
  const compared = comparesAll ? totalSpent : budgetedSpent;

  let forecast: Forecast | null = null;
  if (inProgress) {
    const dim = daysInMonth(ym);
    const elapsed = Number(today.slice(8, 10));
    // the variable pace counts everyday spending only: recurring items and loan interest follow their own schedule
    let variable = 0;
    for (const t of ds.transactions) {
      if (!t.date.startsWith(ym) || t.date > today) continue;
      if (t.type === "expense" && !t.recurringId) variable += t.amountBaseMinor;
      else if (t.type === "refund") variable -= t.amountBaseMinor;
    }
    const rate = elapsed > 0 ? Math.round(variable / elapsed) : 0;
    let upcoming = 0;
    for (const r of ds.recurring) {
      if (!r.active || r.type !== "expense") continue;
      const acc = ds.accounts.find((a) => a.id === r.accountId);
      if (acc && acc.currency !== "ILS") continue; // foreign recurring items are left out of the estimate
      upcoming += r.amountMinor * occurrencesBetween(r, addDays(today, 1), monthEnd(ym)).length;
    }
    const remainingDays = dim - elapsed;
    forecast = {
      projectedMinor: elapsed < FORECAST_MIN_DAYS ? null
        : totalSpent + (remainingDays > 0 ? mulDiv(Math.max(variable, 0), remainingDays, elapsed) : 0) + upcoming,
      spentSoFarMinor: totalSpent, upcomingRecurringMinor: upcoming, variableRatePerDayMinor: rate,
      daysElapsed: elapsed, daysInMonth: dim, isEstimate: true,
    };
  }

  return {
    month: ym, budgets: eff, lines, unbudgeted, totalBudgetMinor: totalBudget, totalSpentMinor: totalSpent,
    comparedSpentMinor: compared, comparesAll, unbudgetedSpentMinor: totalSpent - budgetedSpent,
    totalLevel: alertLevel(compared, totalBudget), forecast,
  };
}

/** Expected income still to arrive this month from active recurring income schedules (base currency only). */
export function upcomingRecurringIncome(ds: Dataset, today: ISODate): number {
  let s = 0;
  for (const r of ds.recurring) {
    if (!r.active || r.type !== "income") continue;
    const acc = ds.accounts.find((a) => a.id === r.accountId);
    if (acc && acc.currency !== "ILS") continue;
    s += r.amountMinor * occurrencesBetween(r, addDays(today, 1), monthEnd(today)).length;
  }
  return s;
}

export const daysLeftInMonth = (today: ISODate) => diffDays(today, monthEnd(today));
