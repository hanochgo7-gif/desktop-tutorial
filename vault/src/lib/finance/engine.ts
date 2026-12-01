// VAULT financial calculation engine. Every number the app shows comes from here.
//
// Rules (see docs/FINANCIAL_RULES.md):
//  • Net worth = all assets − all liabilities. Accounts count once, from their computed balance; standalone assets
//    from their latest value snapshot; liabilities from their balance. A negative account balance (e.g. a credit
//    card) is a liability, never a negative asset.
//  • Cash flow counts only income, expense, refunds (reduce expense) and the interest part of loan payments.
//    Transfers, asset purchases and sales, loan principal, balance adjustments and value changes are not cash flow.
//  • Savings rate = (income − expense) / income. Budget utilisation = actual / budget.
//  • Emergency cushion = liquid assets / average monthly expense.
//  • Money is integer minor units; conversion to ILS uses the rate stored on each transaction (history is fixed)
//    or, for balances, the latest manual rate on or before the valuation date.
import { convertMinor, sumMinor, ratio, BASE_CURRENCY } from "./money";
import { addMonths, monthEnd, monthKey, todayISO } from "./dates";
import type { Account, AccountType, Asset, Dataset, ExchangeRate, ISODate, Liability, Transaction } from "./types";

export const LIQUID_ACCOUNT_TYPES: AccountType[] = ["bank", "cash", "savings"];

// ---------------------------------------------------------------- exchange rates
export interface RateLookup { rate: number; asOf: ISODate | null; approximate: boolean }

/** Latest rate on or before date; if none, the earliest later rate flagged approximate; null when none exists. */
export function rateOn(ds: Pick<Dataset, "rates">, currency: string, date: ISODate): RateLookup | null {
  if (currency === BASE_CURRENCY) return { rate: 1, asOf: null, approximate: false };
  let best: ExchangeRate | null = null;
  let earliestAfter: ExchangeRate | null = null;
  for (const r of ds.rates) {
    if (r.currency !== currency) continue;
    if (r.asOf <= date) { if (!best || r.asOf > best.asOf) best = r; }
    else if (!earliestAfter || r.asOf < earliestAfter.asOf) earliestAfter = r;
  }
  if (best) return { rate: best.rateToBase, asOf: best.asOf, approximate: false };
  if (earliestAfter) return { rate: earliestAfter.rateToBase, asOf: earliestAfter.asOf, approximate: true };
  return null;
}

export interface Valuation { baseMinor: number; missingRate: boolean; approximate: boolean }
export function toBase(ds: Pick<Dataset, "rates">, minor: number, currency: string, date: ISODate): Valuation {
  if (currency === BASE_CURRENCY) return { baseMinor: minor, missingRate: false, approximate: false };
  const r = rateOn(ds, currency, date);
  if (!r) return { baseMinor: 0, missingRate: true, approximate: false };
  return { baseMinor: convertMinor(minor, r.rate), missingRate: false, approximate: r.approximate };
}

// ---------------------------------------------------------------- accounts
/** Signed effect of a transaction on an account's balance, in the account's currency. Mirrors SQL account_balance. */
export function accountEffect(t: Transaction, accountId: string): number {
  if (t.toAccountId === accountId) return t.toAmountMinor ?? t.amountMinor;
  if (t.accountId !== accountId) return 0;
  switch (t.type) {
    case "income": case "refund": case "asset_sale": case "adjustment": return t.amountMinor;
    default: return -t.amountMinor; // expense, transfer out, asset purchase, liability payment
  }
}

export function accountBalance(ds: Pick<Dataset, "transactions">, account: Account, asOf: ISODate = "9999-12-31"): number {
  let bal = account.openingDate <= asOf ? account.openingBalanceMinor : 0;
  for (const t of ds.transactions) {
    if (t.date > asOf) continue;
    if (t.accountId === account.id || t.toAccountId === account.id) bal += accountEffect(t, account.id);
  }
  return bal;
}

export function lastActivity(ds: Pick<Dataset, "transactions">, accountId: string): ISODate | null {
  let last: string | null = null;
  for (const t of ds.transactions) if ((t.accountId === accountId || t.toAccountId === accountId) && (!last || t.date > last)) last = t.date;
  return last;
}

// ---------------------------------------------------------------- cash flow
export interface CashFlow {
  incomeMinor: number;
  expenseMinor: number; // consumer expense: expenses − refunds + loan interest
  netMinor: number; // income − expense
  savingsRate: number | null; // net / income
  refundsMinor: number;
  interestMinor: number;
  realizedGainsMinor: number; // from asset sales; shown separately, never as income
  byCategory: Map<string, number>; // expense per top-level category (refunds net)
  incomeByCategory: Map<string, number>;
  bySubcategory: Map<string, number>;
  transactionCount: number;
}

function interestOf(ds: Pick<Dataset, "payments">, tx: Transaction): number {
  const p = ds.payments.find((x) => x.transactionId === tx.id);
  if (!p) return 0;
  return convertMinor(p.interestMinor, tx.fxRate || 1);
}

export function cashFlow(ds: Pick<Dataset, "transactions" | "payments">, from: ISODate, to: ISODate): CashFlow {
  let income = 0, expense = 0, refunds = 0, interest = 0, gains = 0, count = 0;
  const byCategory = new Map<string, number>();
  const incomeByCategory = new Map<string, number>();
  const bySub = new Map<string, number>();
  const add = (m: Map<string, number>, k: string | null, v: number) => { if (k) m.set(k, (m.get(k) ?? 0) + v); };
  for (const t of ds.transactions) {
    if (t.date < from || t.date > to) continue;
    switch (t.type) {
      case "income":
        income += t.amountBaseMinor; add(incomeByCategory, t.categoryId, t.amountBaseMinor); count++; break;
      case "expense":
        expense += t.amountBaseMinor; add(byCategory, t.categoryId, t.amountBaseMinor); add(bySub, t.subcategoryId, t.amountBaseMinor); count++; break;
      case "refund":
        expense -= t.amountBaseMinor; refunds += t.amountBaseMinor;
        add(byCategory, t.categoryId, -t.amountBaseMinor); add(bySub, t.subcategoryId, -t.amountBaseMinor); count++; break;
      case "liability_payment": {
        const i = interestOf(ds, t);
        if (i) { expense += i; interest += i; add(byCategory, t.categoryId, i); }
        count++; break;
      }
      case "asset_sale":
        if (t.realizedGainMinor != null) gains += convertMinor(t.realizedGainMinor, t.fxRate || 1);
        break;
      default: break; // transfer, asset_purchase, adjustment: not cash flow
    }
  }
  const net = income - expense;
  return {
    incomeMinor: income, expenseMinor: expense, netMinor: net, savingsRate: income > 0 ? net / income : null,
    refundsMinor: refunds, interestMinor: interest, realizedGainsMinor: gains, byCategory, incomeByCategory,
    bySubcategory: bySub, transactionCount: count,
  };
}

export const monthFlow = (ds: Pick<Dataset, "transactions" | "payments">, ym: string, upTo?: ISODate) =>
  cashFlow(ds, `${ym}-01`, upTo && upTo < monthEnd(ym) ? upTo : monthEnd(ym));

export interface MonthPoint { month: string; incomeMinor: number; expenseMinor: number; netMinor: number; savingsRate: number | null; hasData: boolean }
export function monthlySeries(ds: Pick<Dataset, "transactions" | "payments">, months: string[]): MonthPoint[] {
  return months.map((m) => {
    const f = monthFlow(ds, m);
    return { month: m, incomeMinor: f.incomeMinor, expenseMinor: f.expenseMinor, netMinor: f.netMinor, savingsRate: f.savingsRate, hasData: f.transactionCount > 0 };
  });
}

/** Average monthly consumer expense over the n full months before `beforeMonth` that have data. Null without data. */
export function averageMonthlyExpense(ds: Pick<Dataset, "transactions" | "payments">, beforeMonth: string, n = 3): number | null {
  const vals: number[] = [];
  for (let i = 1; i <= n; i++) {
    const f = monthFlow(ds, addMonths(beforeMonth, -i));
    if (f.transactionCount > 0 && f.expenseMinor > 0) vals.push(f.expenseMinor);
  }
  if (!vals.length) return null;
  return Math.round(sumMinor(vals) / vals.length);
}

export function averageMonthlyIncome(ds: Pick<Dataset, "transactions" | "payments">, beforeMonth: string, n = 3): number | null {
  const vals: number[] = [];
  for (let i = 1; i <= n; i++) {
    const f = monthFlow(ds, addMonths(beforeMonth, -i));
    if (f.incomeMinor > 0) vals.push(f.incomeMinor);
  }
  if (!vals.length) return null;
  return Math.round(sumMinor(vals) / vals.length);
}

// ---------------------------------------------------------------- assets and liabilities at a date
export function assetValueAt(ds: Pick<Dataset, "snapshots">, asset: Asset, date: ISODate): number {
  let best: { asOf: string; createdAt: string; valueMinor: number } | null = null;
  for (const s of ds.snapshots) {
    if (s.assetId !== asset.id || s.asOf > date) continue;
    if (!best || s.asOf > best.asOf || (s.asOf === best.asOf && s.createdAt > best.createdAt)) best = s;
  }
  return best ? best.valueMinor : 0;
}

/** Cost basis = initial purchase price + purchases − sold share of cost. Null when no cost data exists. */
export function assetCostBasis(ds: Pick<Dataset, "transactions">, asset: Asset): number | null {
  let known = asset.purchasePriceMinor != null;
  let cost = asset.purchasePriceMinor ?? 0;
  for (const t of ds.transactions) {
    if (t.assetId !== asset.id || t.assetCostDeltaMinor == null) continue;
    if (t.type === "asset_purchase") known = true;
    cost += t.assetCostDeltaMinor;
  }
  return known ? Math.max(0, cost) : null;
}

export interface AssetReturn { gainMinor: number; pct: number | null }
/** Unrealized change vs cost basis. Null when there isn't enough data for a reliable figure. */
export function assetReturn(ds: Pick<Dataset, "transactions" | "snapshots">, asset: Asset): AssetReturn | null {
  const cost = assetCostBasis(ds, asset);
  if (cost == null || cost <= 0 || !asset.valueUpdatedAt) return null;
  const gain = asset.currentValueMinor - cost;
  return { gainMinor: gain, pct: ratio(gain, cost) };
}

export function liabilityBalanceAt(ds: Pick<Dataset, "payments">, l: Liability, date: ISODate): number {
  const start = l.startDate ?? l.createdAt.slice(0, 10);
  if (date < start) return 0;
  let bal = l.currentBalanceMinor;
  for (const p of ds.payments) if (p.liabilityId === l.id && p.date > date) bal += p.principalMinor;
  return bal;
}

// ---------------------------------------------------------------- net worth
export interface NetWorth {
  date: ISODate;
  assetsMinor: number;
  liabilitiesMinor: number;
  netWorthMinor: number;
  liquidMinor: number;
  accountsMinor: number; // positive account balances
  investmentsMinor: number; // standalone assets
  missingRates: string[]; // currencies without any rate: their holdings are excluded and flagged
  approximate: boolean;
}

export function netWorthAt(ds: Dataset, date: ISODate): NetWorth {
  let assets = 0, liabilities = 0, liquid = 0, accounts = 0, investments = 0, approximate = false;
  const missing = new Set<string>();
  const val = (minor: number, cur: string) => {
    const v = toBase(ds, minor, cur, date);
    if (v.missingRate) missing.add(cur);
    if (v.approximate) approximate = true;
    return v.baseMinor;
  };
  for (const a of ds.accounts) {
    if (a.openingDate > date && !ds.transactions.some((t) => (t.accountId === a.id || t.toAccountId === a.id) && t.date <= date)) continue;
    const b = val(accountBalance(ds, a, date), a.currency);
    if (b >= 0) {
      assets += b; accounts += b;
      if (LIQUID_ACCOUNT_TYPES.includes(a.type)) liquid += b;
    } else liabilities += -b;
  }
  for (const s of ds.assets) {
    const v = val(assetValueAt(ds, s, date), s.currency);
    assets += v; investments += v;
    if (s.isLiquid) liquid += v;
  }
  for (const l of ds.liabilities) liabilities += val(liabilityBalanceAt(ds, l, date), l.currency);
  return {
    date, assetsMinor: assets, liabilitiesMinor: liabilities, netWorthMinor: assets - liabilities, liquidMinor: liquid,
    accountsMinor: accounts, investmentsMinor: investments, missingRates: [...missing], approximate,
  };
}

/** Net worth at the end of each month (today for the current month). */
export function netWorthSeries(ds: Dataset, months: string[], today: ISODate = todayISO()): NetWorth[] {
  return months.map((m) => netWorthAt(ds, m === monthKey(today) ? today : monthEnd(m)));
}

/** The first date any financial data exists, to avoid drawing fake history before the user started. */
export function dataStart(ds: Dataset): ISODate | null {
  const dates: string[] = [];
  for (const a of ds.accounts) dates.push(a.openingDate);
  for (const t of ds.transactions) dates.push(t.date);
  for (const s of ds.snapshots) dates.push(s.asOf);
  for (const l of ds.liabilities) dates.push(l.startDate ?? l.createdAt.slice(0, 10));
  return dates.length ? dates.sort()[0] : null;
}

/** Liquid assets / average monthly expense, in months. Null without expense history. */
export function emergencyCushionMonths(ds: Dataset, today: ISODate = todayISO()): { months: number | null; liquidMinor: number; avgExpenseMinor: number | null } {
  const nw = netWorthAt(ds, today);
  const avg = averageMonthlyExpense(ds, monthKey(today), 3);
  return { months: avg && avg > 0 ? nw.liquidMinor / avg : null, liquidMinor: nw.liquidMinor, avgExpenseMinor: avg };
}

/** Sum of active liabilities' monthly payments in base currency. */
export function monthlyDebtService(ds: Dataset, today: ISODate = todayISO()): number {
  let s = 0;
  for (const l of ds.liabilities) {
    if (l.archived || l.currentBalanceMinor <= 0 || !l.monthlyPaymentMinor) continue;
    s += toBase(ds, l.monthlyPaymentMinor, l.currency, today).baseMinor;
  }
  return s;
}
