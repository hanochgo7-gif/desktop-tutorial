"use server";
// All writes. Each action: validates on the server (zod), runs as the signed-in user (RLS), lets the database enforce
// the money rules (triggers, constraints, atomic functions), then refreshes the screens.
import { z } from "zod";
import { fail, mutate, validate, type ActionResult } from "@/lib/data/action-utils";
import {
  accountSchema, adjustmentSchema, assetEditSchema, assetSchema, assetTradeSchema, budgetSchema, categorySchema, goalSchema,
  liabilitySchema, paymentSchema, profileSchema, rateSchema, recurringSchema, snapshotSchema, transactionSchema,
  type AccountInput, type AdjustmentInput, type AssetEditInput, type AssetInput, type AssetTradeInput, type BudgetInput,
  type CategoryInput, type GoalInput, type LiabilityInput, type PaymentInput, type ProfileInput, type RateInput,
  type RecurringInput, type SnapshotInput, type TransactionInput,
} from "@/lib/validation/schemas";

const uuid = z.uuid();
const badId = (): ActionResult<never> => ({ ok: false, error: "מזהה לא תקין" });

// ---------------------------------------------------------------- transactions
export async function saveTransaction(input: TransactionInput, id?: string): Promise<ActionResult<{ id: string }>> {
  const v = validate(transactionSchema, input);
  if (!v.ok) return v.result;
  if (id && !uuid.safeParse(id).success) return badId();
  const d = v.data;
  return mutate<{ id: string }>(async (sb) => {
    const row = {
      type: d.type, amount_minor: d.amount, date: d.date, account_id: d.accountId,
      to_account_id: d.type === "transfer" ? d.toAccountId : null,
      to_amount_minor: d.type === "transfer" ? d.toAmount : null,
      category_id: d.type === "transfer" ? null : d.categoryId, subcategory_id: null,
      description: d.description, notes: d.notes, tags: d.tags,
    };
    if (id) {
      // currency follows the (possibly changed) account; the stored rate is kept unless the date changes
      const { error } = await sb.from("transactions").update({ ...row, currency: null }).eq("id", id);
      if (error) return fail(error);
      return { ok: true, message: "התנועה עודכנה", data: { id } };
    }
    let recurringId: string | null = null;
    if (d.repeat !== "none" && d.type !== "refund") {
      const rec = await sb.from("recurring_transactions").insert({
        type: d.type, amount_minor: d.amount, account_id: d.accountId, to_account_id: row.to_account_id, to_amount_minor: row.to_amount_minor,
        category_id: row.category_id, description: d.description, tags: d.tags, frequency: d.repeat, start_date: d.date,
        next_date: d.date,
      }).select("id").single();
      if (rec.error) return fail(rec.error);
      recurringId = rec.data.id as string;
      // the first occurrence is this transaction; the schedule continues from the next one
      const { error } = await sb.rpc("materialize_recurring", { p_today: d.date });
      if (error) return fail(error);
      const created = await sb.from("transactions").select("id").eq("recurring_id", recurringId).eq("occurrence_date", d.date).maybeSingle();
      if (created.error) return fail(created.error);
      if (created.data && (d.notes)) await sb.from("transactions").update({ notes: d.notes }).eq("id", created.data.id);
      return { ok: true, message: "נשמר, והתנועה תירשם אוטומטית בכל מחזור", data: { id: String(created.data?.id ?? "") } };
    }
    const { data, error } = await sb.from("transactions").insert(row).select("id").single();
    if (error) return fail(error);
    return { ok: true, message: "התנועה נשמרה", data: { id: String(data.id) } };
  });
}

const metaSchema = z.object({
  description: z.string().trim().max(120).optional().transform((v) => v || null),
  notes: z.string().trim().max(1000).optional().transform((v) => v || null),
  tags: z.string().optional().transform((v) => [...new Set((v ?? "").split(/[,#\n]/).map((t) => t.trim()).filter(Boolean))].slice(0, 20)),
});
/** Asset trades, loan payments and adjustments: only the text fields can change (amounts are fixed by design). */
export async function updateTransactionMeta(id: string, input: z.input<typeof metaSchema>): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return badId();
  const v = validate(metaSchema, input);
  if (!v.ok) return v.result;
  return mutate(async (sb) => {
    const { error } = await sb.from("transactions").update(v.data).eq("id", id);
    return error ? fail(error) : { ok: true, message: "התנועה עודכנה" };
  });
}

export async function deleteTransaction(id: string): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return badId();
  return mutate(async (sb) => {
    const { error, count } = await sb.from("transactions").delete({ count: "exact" }).eq("id", id);
    if (error) return fail(error);
    if (!count) return { ok: false, error: "התנועה לא נמצאה" };
    return { ok: true, message: "התנועה נמחקה" };
  });
}

// ---------------------------------------------------------------- recurring
export async function saveRecurring(input: RecurringInput, id?: string): Promise<ActionResult> {
  const v = validate(recurringSchema, input);
  if (!v.ok) return v.result;
  if (id && !uuid.safeParse(id).success) return badId();
  const d = v.data;
  return mutate(async (sb) => {
    const row = {
      type: d.type, amount_minor: d.amount, account_id: d.accountId, to_account_id: d.type === "transfer" ? d.toAccountId : null,
      category_id: d.type === "transfer" ? null : d.categoryId, description: d.description, frequency: d.frequency,
      start_date: d.startDate, end_date: d.endDate,
    };
    const { error } = id
      ? await sb.from("recurring_transactions").update(row).eq("id", id)
      : await sb.from("recurring_transactions").insert({ ...row, next_date: d.startDate });
    if (error) return fail(error);
    return { ok: true, message: id ? "התנועה הקבועה עודכנה" : "תנועה קבועה נוספה" };
  });
}

export async function setRecurringActive(id: string, active: boolean): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return badId();
  return mutate(async (sb) => {
    const { error } = await sb.from("recurring_transactions").update({ active }).eq("id", id);
    return error ? fail(error) : { ok: true, message: active ? "הופעל" : "הושהה" };
  });
}

export async function deleteRecurring(id: string): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return badId();
  return mutate(async (sb) => {
    // transactions already created stay (their link is cleared by the database)
    const { error } = await sb.from("recurring_transactions").delete().eq("id", id);
    return error ? fail(error) : { ok: true, message: "התנועה הקבועה נמחקה. תנועות שכבר נרשמו נשארו." };
  });
}

// ---------------------------------------------------------------- accounts
export async function saveAccount(input: AccountInput, id?: string): Promise<ActionResult> {
  const v = validate(accountSchema, input);
  if (!v.ok) return v.result;
  if (id && !uuid.safeParse(id).success) return badId();
  const d = v.data;
  return mutate(async (sb) => {
    const row = { name: d.name, type: d.type, institution: d.institution, currency: d.currency, opening_balance_minor: d.openingBalance, opening_date: d.openingDate, notes: d.notes };
    if (id) {
      const cur = await sb.from("accounts").select("currency").eq("id", id).single();
      if (cur.error) return fail(cur.error);
      if (cur.data.currency !== d.currency) {
        const used = await sb.from("transactions").select("id", { count: "exact", head: true }).or(`account_id.eq.${id},to_account_id.eq.${id}`);
        if ((used.count ?? 0) > 0) return { ok: false, error: "לא ניתן לשנות מטבע של חשבון שיש בו תנועות" };
      }
    }
    const { error } = id ? await sb.from("accounts").update(row).eq("id", id) : await sb.from("accounts").insert(row);
    if (error) return fail(error);
    return { ok: true, message: id ? "החשבון עודכן" : "החשבון נוסף" };
  });
}

export async function setAccountArchived(id: string, archived: boolean): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return badId();
  return mutate(async (sb) => {
    const { error } = await sb.from("accounts").update({ archived }).eq("id", id);
    return error ? fail(error) : { ok: true, message: archived ? "החשבון הועבר לארכיון" : "החשבון הוחזר" };
  });
}

export async function deleteAccount(id: string): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return badId();
  return mutate(async (sb) => {
    const { error } = await sb.from("accounts").delete().eq("id", id);
    return error ? fail(error) : { ok: true, message: "החשבון נמחק" };
  });
}

export async function adjustBalance(input: AdjustmentInput): Promise<ActionResult> {
  const v = validate(adjustmentSchema, input);
  if (!v.ok) return v.result;
  const d = v.data;
  return mutate(async (sb) => {
    const { error } = await sb.rpc("record_balance_adjustment", { p_account_id: d.accountId, p_actual_balance_minor: d.actualBalance, p_date: d.date, p_notes: d.notes });
    return error ? fail(error) : { ok: true, message: "היתרה הותאמה ותועדה" };
  });
}

// ---------------------------------------------------------------- categories and budgets
export async function saveCategory(input: CategoryInput, id?: string): Promise<ActionResult> {
  const v = validate(categorySchema, input);
  if (!v.ok) return v.result;
  if (id && !uuid.safeParse(id).success) return badId();
  const d = v.data;
  return mutate(async (sb) => {
    const { error } = id
      ? await sb.from("categories").update({ name: d.name, color: d.color, icon: d.icon }).eq("id", id)
      : await sb.from("categories").insert({ name: d.name, kind: d.kind, parent_id: d.parentId, color: d.color, icon: d.icon, sort_order: 50 });
    return error ? fail(error) : { ok: true, message: id ? "הקטגוריה עודכנה" : "הקטגוריה נוספה" };
  });
}

export async function setCategoryArchived(id: string, archived: boolean): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return badId();
  return mutate(async (sb) => {
    const { error } = await sb.from("categories").update({ archived }).eq("id", id);
    return error ? fail(error) : { ok: true, message: archived ? "הקטגוריה הוסתרה" : "הקטגוריה הוחזרה" };
  });
}

export async function deleteCategory(id: string): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return badId();
  return mutate(async (sb) => {
    const { error } = await sb.from("categories").delete().eq("id", id);
    if (error?.code === "23503") return { ok: false, error: "יש תנועות בקטגוריה הזו. אפשר להסתיר אותה במקום למחוק." };
    return error ? fail(error) : { ok: true, message: "הקטגוריה נמחקה" };
  });
}

export async function setBudget(input: BudgetInput): Promise<ActionResult> {
  const v = validate(budgetSchema, input);
  if (!v.ok) return v.result;
  const d = v.data;
  return mutate(async (sb) => {
    const month = `${d.month}-01`;
    // first edit of an inherited month: materialise the inherited budgets so the month keeps all its lines
    const own = await sb.from("budgets").select("id", { count: "exact", head: true }).eq("month", month);
    if (own.error) return fail(own.error);
    if ((own.count ?? 0) === 0) {
      const prev = await sb.from("budgets").select("month").lt("month", month).order("month", { ascending: false }).limit(1).maybeSingle();
      if (prev.error) return fail(prev.error);
      if (prev.data) {
        const rows = await sb.from("budgets").select("category_id, amount_minor").eq("month", prev.data.month);
        if (rows.error) return fail(rows.error);
        if (rows.data.length) {
          const ins = await sb.from("budgets").insert(rows.data.map((r) => ({ month, category_id: r.category_id, amount_minor: r.amount_minor })));
          if (ins.error) return fail(ins.error);
        }
      }
    }
    const match = d.categoryId ? sb.from("budgets").delete().eq("month", month).eq("category_id", d.categoryId) : sb.from("budgets").delete().eq("month", month).is("category_id", null);
    if (d.amount == null) {
      const { error } = await match;
      return error ? fail(error) : { ok: true, message: "התקציב הוסר" };
    }
    const existing = d.categoryId
      ? await sb.from("budgets").select("id").eq("month", month).eq("category_id", d.categoryId).maybeSingle()
      : await sb.from("budgets").select("id").eq("month", month).is("category_id", null).maybeSingle();
    if (existing.error) return fail(existing.error);
    const { error } = existing.data
      ? await sb.from("budgets").update({ amount_minor: d.amount }).eq("id", existing.data.id)
      : await sb.from("budgets").insert({ month, category_id: d.categoryId, amount_minor: d.amount });
    return error ? fail(error) : { ok: true, message: "התקציב נשמר" };
  });
}

export async function setBudgetsBulk(month: string, items: { categoryId: string; amount: string }[]): Promise<ActionResult> {
  if (!/^\d{4}-\d{2}$/.test(month)) return { ok: false, error: "חודש לא תקין" };
  for (const it of items) {
    const v = validate(budgetSchema, { month, categoryId: it.categoryId, amount: it.amount });
    if (!v.ok) return v.result;
  }
  let last: ActionResult = { ok: true };
  for (const it of items) {
    last = await setBudget({ month, categoryId: it.categoryId, amount: it.amount });
    if (!last.ok) return last;
  }
  return { ok: true, message: `נשמרו ${items.length} תקציבים` };
}

// ---------------------------------------------------------------- assets
export async function createAsset(input: AssetInput): Promise<ActionResult> {
  const v = validate(assetSchema, input);
  if (!v.ok) return v.result;
  const d = v.data;
  return mutate(async (sb) => {
    const funded = !!d.fundFromAccountId;
    const ins = await sb.from("assets").insert({
      name: d.name, category: d.category, currency: d.currency, is_liquid: d.isLiquid, notes: d.notes,
      purchase_price_minor: funded ? null : d.purchasePrice, purchase_date: funded ? d.valueDate : d.purchaseDate,
      current_value_minor: funded ? 0 : d.currentValue, value_updated_at: funded ? null : d.valueDate,
    }).select("id").single();
    if (ins.error) return fail(ins.error);
    if (funded && d.currentValue > 0) {
      const { error } = await sb.rpc("record_asset_purchase", { p_account_id: d.fundFromAccountId, p_asset_id: ins.data.id, p_amount_minor: d.currentValue, p_date: d.valueDate, p_description: `רכישת ${d.name}` });
      if (error) {
        await sb.from("assets").delete().eq("id", ins.data.id);
        return fail(error);
      }
    }
    return { ok: true, message: funded ? "הנכס נוסף והרכישה נרשמה מהחשבון" : "הנכס נוסף" };
  });
}

export async function updateAsset(id: string, input: AssetEditInput): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return badId();
  const v = validate(assetEditSchema, input);
  if (!v.ok) return v.result;
  const d = v.data;
  return mutate(async (sb) => {
    const { error } = await sb.from("assets").update({ name: d.name, category: d.category, purchase_price_minor: d.purchasePrice, purchase_date: d.purchaseDate, is_liquid: d.isLiquid, notes: d.notes }).eq("id", id);
    return error ? fail(error) : { ok: true, message: "הנכס עודכן" };
  });
}

export async function addSnapshot(input: SnapshotInput): Promise<ActionResult> {
  const v = validate(snapshotSchema, input);
  if (!v.ok) return v.result;
  const d = v.data;
  return mutate(async (sb) => {
    const { error } = await sb.from("asset_snapshots").insert({ asset_id: d.assetId, value_minor: d.value, as_of: d.date, note: d.note });
    return error ? fail(error) : { ok: true, message: "השווי עודכן ונשמר בהיסטוריה" };
  });
}

export async function deleteSnapshot(id: string): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return badId();
  return mutate(async (sb) => {
    const s = await sb.from("asset_snapshots").select("transaction_id").eq("id", id).single();
    if (s.error) return fail(s.error);
    if (s.data.transaction_id) return { ok: false, error: "העדכון נוצר מרכישה או ממכירה. כדי לבטל אותו יש למחוק את התנועה." };
    const { error } = await sb.from("asset_snapshots").delete().eq("id", id);
    return error ? fail(error) : { ok: true, message: "עדכון השווי נמחק" };
  });
}

export async function tradeAsset(kind: "buy" | "sell", input: AssetTradeInput): Promise<ActionResult> {
  const v = validate(assetTradeSchema, input);
  if (!v.ok) return v.result;
  const d = v.data;
  return mutate(async (sb) => {
    const { error } = kind === "buy"
      ? await sb.rpc("record_asset_purchase", { p_account_id: d.accountId, p_asset_id: d.assetId, p_amount_minor: d.amount, p_date: d.date, p_notes: d.notes })
      : await sb.rpc("record_asset_sale", { p_account_id: d.accountId, p_asset_id: d.assetId, p_amount_minor: d.amount, p_date: d.date, p_sell_all: d.sellAll, p_notes: d.notes });
    return error ? fail(error) : { ok: true, message: kind === "buy" ? "הרכישה נרשמה" : "המכירה נרשמה" };
  });
}

export async function setAssetArchived(id: string, archived: boolean): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return badId();
  return mutate(async (sb) => {
    const { error } = await sb.from("assets").update({ archived }).eq("id", id);
    return error ? fail(error) : { ok: true, message: archived ? "הנכס הועבר לארכיון" : "הנכס הוחזר" };
  });
}

export async function deleteAsset(id: string): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return badId();
  return mutate(async (sb) => {
    const { error } = await sb.from("assets").delete().eq("id", id);
    if (error?.code === "23503") return { ok: false, error: "לנכס יש תנועות רכישה או מכירה. מחקו אותן קודם, או העבירו את הנכס לארכיון." };
    return error ? fail(error) : { ok: true, message: "הנכס נמחק" };
  });
}

// ---------------------------------------------------------------- liabilities
export async function saveLiability(input: LiabilityInput, id?: string): Promise<ActionResult> {
  const v = validate(liabilitySchema, input);
  if (!v.ok) return v.result;
  if (id && !uuid.safeParse(id).success) return badId();
  const d = v.data;
  return mutate(async (sb) => {
    const row = {
      name: d.name, type: d.type, lender: d.lender, currency: d.currency, original_amount_minor: d.originalAmount,
      current_balance_minor: d.currentBalance, interest_rate: d.interestRate, interest_type: d.interestType, start_date: d.startDate,
      end_date: d.endDate, monthly_payment_minor: d.monthlyPayment, next_payment_date: d.nextPaymentDate, notes: d.notes,
    };
    if (id) {
      const pays = await sb.from("liability_payments").select("id", { count: "exact", head: true }).eq("liability_id", id);
      const cur = await sb.from("liabilities").select("currency").eq("id", id).single();
      if (cur.error) return fail(cur.error);
      if ((pays.count ?? 0) > 0 && cur.data.currency !== d.currency) return { ok: false, error: "לא ניתן לשנות מטבע של התחייבות שיש לה תשלומים" };
    }
    const { error } = id ? await sb.from("liabilities").update(row).eq("id", id) : await sb.from("liabilities").insert(row);
    return error ? fail(error) : { ok: true, message: id ? "ההתחייבות עודכנה" : "ההתחייבות נוספה" };
  });
}

export async function recordPayment(input: PaymentInput): Promise<ActionResult> {
  const v = validate(paymentSchema, input);
  if (!v.ok) return v.result;
  const d = v.data;
  return mutate(async (sb) => {
    const { error } = await sb.rpc("record_liability_payment", { p_account_id: d.accountId, p_liability_id: d.liabilityId, p_principal_minor: d.principal, p_interest_minor: d.interest, p_date: d.date, p_notes: d.notes });
    return error ? fail(error) : { ok: true, message: "התשלום נרשם והיתרה עודכנה" };
  });
}

export async function setLiabilityArchived(id: string, archived: boolean): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return badId();
  return mutate(async (sb) => {
    const { error } = await sb.from("liabilities").update({ archived }).eq("id", id);
    return error ? fail(error) : { ok: true, message: archived ? "ההתחייבות הועברה לארכיון" : "ההתחייבות הוחזרה" };
  });
}

export async function deleteLiability(id: string): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return badId();
  return mutate(async (sb) => {
    const { error } = await sb.from("liabilities").delete().eq("id", id);
    if (error?.code === "23503") return { ok: false, error: "להתחייבות יש תשלומים רשומים. מחקו אותם קודם, או העבירו אותה לארכיון." };
    return error ? fail(error) : { ok: true, message: "ההתחייבות נמחקה" };
  });
}

// ---------------------------------------------------------------- goals
export async function saveGoal(input: GoalInput, id?: string): Promise<ActionResult> {
  const v = validate(goalSchema, input);
  if (!v.ok) return v.result;
  if (id && !uuid.safeParse(id).success) return badId();
  const d = v.data;
  return mutate(async (sb) => {
    const row = {
      name: d.name, kind: d.kind, target_minor: d.target, current_minor: d.current, target_date: d.targetDate,
      monthly_contribution_minor: d.monthlyContribution, status: d.status,
      linked_account_id: d.kind === "net_worth" || d.kind === "debt_payoff" ? null : d.linkedAccountId,
      linked_liability_id: d.kind === "debt_payoff" ? d.linkedLiabilityId : null, notes: d.notes,
    };
    const { error } = id ? await sb.from("goals").update(row).eq("id", id) : await sb.from("goals").insert(row);
    return error ? fail(error) : { ok: true, message: id ? "היעד עודכן" : "היעד נוסף" };
  });
}

export async function deleteGoal(id: string): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return badId();
  return mutate(async (sb) => {
    const { error } = await sb.from("goals").delete().eq("id", id);
    return error ? fail(error) : { ok: true, message: "היעד נמחק" };
  });
}

// ---------------------------------------------------------------- exchange rates and profile
export async function saveRate(input: RateInput): Promise<ActionResult> {
  const v = validate(rateSchema, input);
  if (!v.ok) return v.result;
  const d = v.data;
  return mutate(async (sb) => {
    const existing = await sb.from("exchange_rates").select("id").eq("currency", d.currency).eq("as_of", d.asOf).maybeSingle();
    if (existing.error) return fail(existing.error);
    const { error } = existing.data
      ? await sb.from("exchange_rates").update({ rate_to_base: d.rate }).eq("id", existing.data.id)
      : await sb.from("exchange_rates").insert({ currency: d.currency, rate_to_base: d.rate, as_of: d.asOf });
    return error ? fail(error) : { ok: true, message: "השער נשמר. תנועות קודמות נשארות בשער שבו נרשמו." };
  });
}

export async function deleteRate(id: string): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return badId();
  return mutate(async (sb) => {
    const { error } = await sb.from("exchange_rates").delete().eq("id", id);
    return error ? fail(error) : { ok: true, message: "השער נמחק" };
  });
}

export async function saveProfile(input: ProfileInput): Promise<ActionResult> {
  const v = validate(profileSchema, input);
  if (!v.ok) return v.result;
  const d = v.data;
  return mutate(async (sb, uid) => {
    const { error } = await sb.from("profiles").update({ display_name: d.displayName, monthly_savings_target_minor: d.monthlySavingsTarget }).eq("id", uid);
    return error ? fail(error) : { ok: true, message: "ההגדרות נשמרו" };
  });
}
