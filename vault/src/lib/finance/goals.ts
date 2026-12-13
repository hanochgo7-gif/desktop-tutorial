// Goal progress: current amount (manual, or derived from net worth / an account / a liability), percent, remaining,
// pace (measured from real history when the goal is linked, otherwise the planned monthly deposit) and a forecast.
import { addMonths, monthEnd, monthKey, monthsBetween } from "./dates";
import { accountBalance, liabilityBalanceAt, netWorthAt, toBase } from "./engine";
import type { Dataset, Goal, ISODate } from "./types";

export interface GoalProgress {
  goal: Goal;
  currentMinor: number;
  targetMinor: number;
  percent: number; // 0..1+
  remainingMinor: number;
  paceMinorPerMonth: number | null;
  paceSource: "measured" | "planned" | null;
  forecastDate: string | null; // YYYY-MM
  onTrack: boolean | null; // vs target date
  requiredPerMonthMinor: number | null; // to hit the target date
  source: "manual" | "net_worth" | "account" | "liability";
}

function currentFor(ds: Dataset, g: Goal, date: ISODate): { value: number; source: GoalProgress["source"] } | null {
  if (g.kind === "net_worth") return { value: netWorthAt(ds, date).netWorthMinor, source: "net_worth" };
  if (g.linkedLiabilityId) {
    const l = ds.liabilities.find((x) => x.id === g.linkedLiabilityId);
    if (!l) return null;
    const paid = l.originalAmountMinor - liabilityBalanceAt(ds, l, date);
    return { value: Math.max(0, toBase(ds, paid, l.currency, date).baseMinor), source: "liability" };
  }
  if (g.linkedAccountId) {
    const a = ds.accounts.find((x) => x.id === g.linkedAccountId);
    if (!a) return null;
    return { value: toBase(ds, accountBalance(ds, a, date), a.currency, date).baseMinor, source: "account" };
  }
  return null;
}

export function goalProgress(ds: Dataset, g: Goal, today: ISODate): GoalProgress {
  const linked = currentFor(ds, g, today);
  const current = linked ? linked.value : g.currentMinor;
  const source = linked ? linked.source : "manual";
  const remaining = Math.max(0, g.targetMinor - current);

  let pace: number | null = null;
  let paceSource: GoalProgress["paceSource"] = null;
  if (linked) {
    // measured: average monthly change over the last 3 months, if there was data 3 months ago
    const past = monthEnd(addMonths(monthKey(today), -3));
    const then = currentFor(ds, g, past);
    const hasHistory = ds.transactions.some((t) => t.date <= past) || ds.snapshots.some((s) => s.asOf <= past);
    if (then && hasHistory) { pace = Math.round((current - then.value) / 3); paceSource = "measured"; }
  }
  if (pace == null && g.monthlyContributionMinor) { pace = g.monthlyContributionMinor; paceSource = "planned"; }

  let forecastDate: string | null = null;
  if (remaining === 0) forecastDate = monthKey(today);
  else if (pace && pace > 0) forecastDate = addMonths(monthKey(today), Math.ceil(remaining / pace));

  let required: number | null = null;
  let onTrack: boolean | null = null;
  if (g.targetDate && remaining > 0) {
    const months = Math.max(1, monthsBetween(today, g.targetDate));
    required = Math.ceil(remaining / months);
    onTrack = forecastDate ? forecastDate <= g.targetDate.slice(0, 7) : false;
  } else if (remaining === 0) onTrack = true;

  return {
    goal: g, currentMinor: current, targetMinor: g.targetMinor, percent: g.targetMinor > 0 ? Math.max(0, current) / g.targetMinor : 0,
    remainingMinor: remaining, paceMinorPerMonth: pace, paceSource, forecastDate, onTrack, requiredPerMonthMinor: required, source,
  };
}
