import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/finance/dates";
import type {
  Account, Asset, AssetSnapshot, Budget, Category, Dataset, ExchangeRate, Goal, Liability, LiabilityPayment,
  RecurringTransaction, Transaction,
} from "@/lib/finance/types";

type Row = Record<string, unknown>;
const n = (v: unknown) => (v == null ? 0 : Number(v));
const nn = (v: unknown) => (v == null ? null : Number(v));
const s = (v: unknown) => (v == null ? null : String(v));

export const mapAccount = (r: Row): Account => ({
  id: String(r.id), name: String(r.name), type: r.type as Account["type"], institution: s(r.institution), currency: String(r.currency),
  openingBalanceMinor: n(r.opening_balance_minor), openingDate: String(r.opening_date), archived: !!r.archived, notes: s(r.notes),
  createdAt: String(r.created_at),
});
export const mapCategory = (r: Row): Category => ({
  id: String(r.id), parentId: s(r.parent_id), kind: r.kind as Category["kind"], name: String(r.name), icon: s(r.icon), color: s(r.color),
  systemKey: (r.system_key ?? null) as Category["systemKey"], sortOrder: n(r.sort_order), archived: !!r.archived,
});
export const mapTransaction = (r: Row): Transaction => ({
  id: String(r.id), type: r.type as Transaction["type"], amountMinor: n(r.amount_minor), currency: String(r.currency), fxRate: n(r.fx_rate) || 1,
  amountBaseMinor: n(r.amount_base_minor), date: String(r.date), accountId: String(r.account_id), toAccountId: s(r.to_account_id),
  toAmountMinor: nn(r.to_amount_minor), categoryId: s(r.category_id), subcategoryId: s(r.subcategory_id), assetId: s(r.asset_id),
  liabilityId: s(r.liability_id), assetCostDeltaMinor: nn(r.asset_cost_delta_minor), realizedGainMinor: nn(r.realized_gain_minor),
  refundOfId: s(r.refund_of_id), recurringId: s(r.recurring_id), description: s(r.description), notes: s(r.notes),
  tags: (r.tags as string[] | null) ?? [], createdAt: String(r.created_at),
  source: (r.source as Transaction["source"]) ?? "manual",
});
export const mapAsset = (r: Row): Asset => ({
  id: String(r.id), name: String(r.name), category: r.category as Asset["category"], currency: String(r.currency),
  purchasePriceMinor: nn(r.purchase_price_minor), purchaseDate: s(r.purchase_date), currentValueMinor: n(r.current_value_minor),
  valueUpdatedAt: s(r.value_updated_at), isLiquid: !!r.is_liquid, archived: !!r.archived, notes: s(r.notes), createdAt: String(r.created_at),
});
export const mapSnapshot = (r: Row): AssetSnapshot => ({
  id: String(r.id), assetId: String(r.asset_id), asOf: String(r.as_of), valueMinor: n(r.value_minor), note: s(r.note),
  transactionId: s(r.transaction_id), createdAt: String(r.created_at),
});
export const mapLiability = (r: Row): Liability => ({
  id: String(r.id), name: String(r.name), type: r.type as Liability["type"], lender: s(r.lender), currency: String(r.currency),
  originalAmountMinor: n(r.original_amount_minor), currentBalanceMinor: n(r.current_balance_minor), interestRate: nn(r.interest_rate),
  interestType: r.interest_type as Liability["interestType"], startDate: s(r.start_date), endDate: s(r.end_date),
  monthlyPaymentMinor: nn(r.monthly_payment_minor), nextPaymentDate: s(r.next_payment_date), archived: !!r.archived, notes: s(r.notes),
  createdAt: String(r.created_at),
});
export const mapPayment = (r: Row): LiabilityPayment => ({
  id: String(r.id), liabilityId: String(r.liability_id), transactionId: String(r.transaction_id), date: String(r.date),
  principalMinor: n(r.principal_minor), interestMinor: n(r.interest_minor),
});
export const mapBudget = (r: Row): Budget => ({ id: String(r.id), month: String(r.month), categoryId: s(r.category_id), amountMinor: n(r.amount_minor) });
export const mapGoal = (r: Row): Goal => ({
  id: String(r.id), name: String(r.name), kind: r.kind as Goal["kind"], targetMinor: n(r.target_minor), currentMinor: n(r.current_minor),
  targetDate: s(r.target_date), monthlyContributionMinor: nn(r.monthly_contribution_minor), status: r.status as Goal["status"],
  linkedAccountId: s(r.linked_account_id), linkedLiabilityId: s(r.linked_liability_id), notes: s(r.notes), createdAt: String(r.created_at),
});
export const mapRecurring = (r: Row): RecurringTransaction => ({
  id: String(r.id), type: r.type as RecurringTransaction["type"], amountMinor: n(r.amount_minor), accountId: String(r.account_id),
  toAccountId: s(r.to_account_id), toAmountMinor: nn(r.to_amount_minor), categoryId: s(r.category_id), subcategoryId: s(r.subcategory_id),
  description: s(r.description), frequency: r.frequency as RecurringTransaction["frequency"], intervalCount: n(r.interval_count) || 1,
  startDate: String(r.start_date), nextDate: String(r.next_date), endDate: s(r.end_date), active: !!r.active, tags: (r.tags as string[] | null) ?? [],
});
export const mapRate = (r: Row): ExchangeRate => ({ id: String(r.id), currency: String(r.currency), rateToBase: n(r.rate_to_base), asOf: String(r.as_of) });

export interface SessionUser { id: string; email: string | null }

/** The signed-in user, verified on the server. Redirects to /login when there is none. Cached per request. */
export const requireUser = cache(async (): Promise<SessionUser> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (error || !sub) redirect("/login");
  return { id: sub, email: (data?.claims?.email as string | undefined) ?? null };
});

/** PostgREST returns at most 1000 rows per request by default; page through big tables. */
async function all(build: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: { message: string } | null }>) {
  const out: Row[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await build(from, from + size - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < size) break;
  }
  return out;
}

/**
 * Loads everything the engine needs for the signed-in user, fresh from the database (RLS applies; nothing is cached
 * across requests). Due recurring transactions are written first, idempotently, so every screen sees them.
 */
export const loadDataset = cache(async (): Promise<{ user: SessionUser; ds: Dataset; today: string }> => {
  const user = await requireUser();
  const supabase = await createClient();
  const today = todayISO();
  const rec = await supabase.rpc("materialize_recurring", { p_today: today });
  if (rec.error) console.error("materialize_recurring failed:", rec.error.message);

  const q = (table: string, order: string, asc = true) => all((a, b) => supabase.from(table).select("*").order(order, { ascending: asc }).order("id").range(a, b));
  const [profile, accounts, categories, transactions, assets, snapshots, liabilities, payments, budgets, goals, recurring, rates] = await Promise.all([
    supabase.from("profiles").select("*").maybeSingle(),
    q("accounts", "created_at"), q("categories", "sort_order"), q("transactions", "date", false), q("assets", "created_at"),
    q("asset_snapshots", "as_of"), q("liabilities", "created_at"), q("liability_payments", "date"), q("budgets", "month"),
    q("goals", "created_at"), q("recurring_transactions", "next_date"), q("exchange_rates", "as_of"),
  ]);
  if (profile.error) throw new Error(profile.error.message);
  if (!profile.data || categories.length === 0) {
    // a user created before the sign-up trigger existed: create the profile and default categories now
    await supabase.rpc("ensure_profile");
  }
  const p = profile.data as Row | null;
  const ds: Dataset = {
    profile: p ? { id: String(p.id), displayName: s(p.display_name), baseCurrency: String(p.base_currency), monthlySavingsTargetMinor: nn(p.monthly_savings_target_minor) } : null,
    accounts: accounts.map(mapAccount), categories: categories.map(mapCategory), transactions: transactions.map(mapTransaction),
    assets: assets.map(mapAsset), snapshots: snapshots.map(mapSnapshot), liabilities: liabilities.map(mapLiability),
    payments: payments.map(mapPayment), budgets: budgets.map(mapBudget), goals: goals.map(mapGoal), recurring: recurring.map(mapRecurring),
    rates: rates.map(mapRate),
  };
  if (!profile.data || categories.length === 0) {
    const again = await all((a, b) => supabase.from("categories").select("*").order("sort_order").order("id").range(a, b));
    ds.categories = again.map(mapCategory);
  }
  return { user, ds, today };
});
