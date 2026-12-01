// Form schemas, shared by the browser (instant feedback) and the Server Actions (authoritative validation).
// Inputs are strings as typed; outputs are typed values with money in minor units.
import { z } from "zod";
import { parseMoney } from "@/lib/finance/money";
import { isValidISO } from "@/lib/finance/dates";

const msg = {
  amount: "נא להזין סכום תקין (עד 2 ספרות אחרי הנקודה)",
  positive: "הסכום חייב להיות גדול מאפס",
  date: "תאריך לא תקין",
  required: "שדה חובה",
};

const money = (opts: { allowZero?: boolean; allowNegative?: boolean } = {}) =>
  z.string().trim().min(1, msg.amount).transform((v, ctx) => {
    const m = parseMoney(v);
    if (m == null) { ctx.addIssue({ code: "custom", message: msg.amount }); return z.NEVER; }
    if (!opts.allowNegative && m < 0) { ctx.addIssue({ code: "custom", message: msg.positive }); return z.NEVER; }
    if (!opts.allowZero && m === 0) { ctx.addIssue({ code: "custom", message: msg.positive }); return z.NEVER; }
    return m;
  });
const optionalMoney = (opts: { allowNegative?: boolean } = {}) =>
  z.string().trim().optional().transform((v, ctx) => {
    if (!v) return null;
    const m = parseMoney(v);
    if (m == null || (!opts.allowNegative && m < 0)) { ctx.addIssue({ code: "custom", message: msg.amount }); return z.NEVER; }
    return m;
  });
const isoDate = z.string().trim().refine(isValidISO, msg.date);
const optionalDate = z.string().trim().optional().transform((v, ctx) => {
  if (!v) return null;
  if (!isValidISO(v)) { ctx.addIssue({ code: "custom", message: msg.date }); return z.NEVER; }
  return v;
});
const id = z.uuid("בחירה לא תקינה");
const optionalId = z.string().optional().transform((v, ctx) => {
  if (!v) return null;
  if (!z.uuid().safeParse(v).success) { ctx.addIssue({ code: "custom", message: "בחירה לא תקינה" }); return z.NEVER; }
  return v;
});
const text = (max: number) => z.string().trim().max(max, `עד ${max} תווים`).optional().transform((v) => (v ? v : null));
const name = (max: number) => z.string().trim().min(1, msg.required).max(max, `עד ${max} תווים`);
const currency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "קוד מטבע לא תקין");
const tags = z.string().optional().transform((v) =>
  [...new Set((v ?? "").split(/[,#\n]/).map((t) => t.trim()).filter(Boolean))].slice(0, 20).map((t) => t.slice(0, 30)));

// ---------------------------------------------------------------- transactions
export const transactionSchema = z.object({
  type: z.enum(["income", "expense", "transfer", "refund"]),
  amount: money(),
  accountId: id,
  toAccountId: optionalId,
  toAmount: optionalMoney(),
  categoryId: optionalId,
  date: isoDate,
  description: text(120),
  notes: text(1000),
  tags,
  repeat: z.enum(["none", "weekly", "monthly", "yearly"]).default("none"),
}).superRefine((v, ctx) => {
  if (v.type === "transfer") {
    if (!v.toAccountId) ctx.addIssue({ code: "custom", path: ["toAccountId"], message: "יש לבחור חשבון יעד" });
    else if (v.toAccountId === v.accountId) ctx.addIssue({ code: "custom", path: ["toAccountId"], message: "חשבון היעד חייב להיות שונה מחשבון המקור" });
  } else if (!v.categoryId) ctx.addIssue({ code: "custom", path: ["categoryId"], message: "יש לבחור קטגוריה" });
});
export type TransactionInput = z.input<typeof transactionSchema>;

// ---------------------------------------------------------------- accounts
export const ACCOUNT_TYPES = ["bank", "cash", "savings", "investment", "brokerage", "deposit", "credit_card", "other"] as const;
export const accountSchema = z.object({
  name: name(60),
  type: z.enum(ACCOUNT_TYPES),
  institution: text(80),
  currency,
  openingBalance: money({ allowZero: true, allowNegative: true }),
  openingDate: isoDate,
  notes: text(1000),
});
export type AccountInput = z.input<typeof accountSchema>;

export const adjustmentSchema = z.object({
  accountId: id,
  actualBalance: money({ allowZero: true, allowNegative: true }),
  date: isoDate,
  notes: text(500),
});
export type AdjustmentInput = z.input<typeof adjustmentSchema>;

// ---------------------------------------------------------------- categories and budgets
export const categorySchema = z.object({
  name: name(60),
  kind: z.enum(["income", "expense"]),
  parentId: optionalId,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().transform((v) => v ?? null),
  icon: text(40),
});
export type CategoryInput = z.input<typeof categorySchema>;

export const budgetSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, "חודש לא תקין"),
  categoryId: optionalId, // empty = overall budget
  amount: z.string().trim().optional().transform((v, ctx) => {
    if (!v) return null; // empty clears the budget
    const m = parseMoney(v);
    if (m == null || m < 0) { ctx.addIssue({ code: "custom", message: msg.amount }); return z.NEVER; }
    return m;
  }),
});
export type BudgetInput = z.input<typeof budgetSchema>;

// ---------------------------------------------------------------- assets
export const ASSET_CATEGORIES = ["portfolio", "stock", "etf", "fund", "pension", "deposit", "real_estate", "vehicle", "crypto", "other"] as const;
export const assetSchema = z.object({
  name: name(80),
  category: z.enum(ASSET_CATEGORIES),
  currency,
  currentValue: money({ allowZero: true }),
  valueDate: isoDate,
  purchasePrice: optionalMoney(),
  purchaseDate: optionalDate,
  isLiquid: z.boolean().default(false),
  notes: text(1000),
  fundFromAccountId: optionalId, // buy now from an account: the value becomes a purchase, not a free gain
});
export type AssetInput = z.input<typeof assetSchema>;

export const assetEditSchema = z.object({
  name: name(80),
  category: z.enum(ASSET_CATEGORIES),
  purchasePrice: optionalMoney(),
  purchaseDate: optionalDate,
  isLiquid: z.boolean().default(false),
  notes: text(1000),
});
export type AssetEditInput = z.input<typeof assetEditSchema>;

export const snapshotSchema = z.object({ assetId: id, value: money({ allowZero: true }), date: isoDate, note: text(200) });
export type SnapshotInput = z.input<typeof snapshotSchema>;

export const assetTradeSchema = z.object({
  assetId: id, accountId: id, amount: money(), date: isoDate, sellAll: z.boolean().default(false), notes: text(500),
});
export type AssetTradeInput = z.input<typeof assetTradeSchema>;

// ---------------------------------------------------------------- liabilities
export const LIABILITY_TYPES = ["loan", "mortgage", "credit", "debt", "future_payment", "other"] as const;
export const INTEREST_TYPES = ["fixed", "variable", "prime", "cpi_linked", "none"] as const;
export const liabilitySchema = z.object({
  name: name(80),
  type: z.enum(LIABILITY_TYPES),
  lender: text(80),
  currency,
  originalAmount: money({ allowZero: true }),
  currentBalance: money({ allowZero: true }),
  interestRate: z.string().trim().optional().transform((v, ctx) => {
    if (!v) return null;
    const r = Number(v.replace("%", ""));
    if (!Number.isFinite(r) || r < 0 || r > 100) { ctx.addIssue({ code: "custom", message: "ריבית בין 0 ל-100" }); return z.NEVER; }
    return Math.round(r * 10000) / 10000;
  }),
  interestType: z.enum(INTEREST_TYPES),
  startDate: optionalDate,
  endDate: optionalDate,
  monthlyPayment: optionalMoney(),
  nextPaymentDate: optionalDate,
  notes: text(1000),
}).superRefine((v, ctx) => {
  if (v.startDate && v.endDate && v.endDate < v.startDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: "מועד הסיום לפני מועד ההתחלה" });
  if (v.currentBalance > v.originalAmount && v.originalAmount > 0) ctx.addIssue({ code: "custom", path: ["currentBalance"], message: "היתרה גבוהה מהסכום המקורי" });
});
export type LiabilityInput = z.input<typeof liabilitySchema>;

export const paymentSchema = z.object({
  liabilityId: id, accountId: id, principal: money({ allowZero: true }), interest: money({ allowZero: true }), date: isoDate, notes: text(500),
}).refine((v) => v.principal + v.interest > 0, { path: ["principal"], message: "יש להזין קרן ו/או ריבית" });
export type PaymentInput = z.input<typeof paymentSchema>;

// ---------------------------------------------------------------- goals
export const GOAL_KINDS = ["net_worth", "savings", "emergency_fund", "purchase", "debt_payoff", "investment", "other"] as const;
export const goalSchema = z.object({
  name: name(80),
  kind: z.enum(GOAL_KINDS),
  target: money(),
  current: money({ allowZero: true }),
  targetDate: optionalDate,
  monthlyContribution: optionalMoney(),
  status: z.enum(["active", "achieved", "paused", "cancelled"]).default("active"),
  linkedAccountId: optionalId,
  linkedLiabilityId: optionalId,
  notes: text(1000),
}).superRefine((v, ctx) => {
  if (v.kind === "debt_payoff" && !v.linkedLiabilityId) ctx.addIssue({ code: "custom", path: ["linkedLiabilityId"], message: "יש לבחור את ההתחייבות לסגירה" });
});
export type GoalInput = z.input<typeof goalSchema>;

// ---------------------------------------------------------------- recurring, rates, profile
export const recurringSchema = z.object({
  type: z.enum(["income", "expense", "transfer"]),
  amount: money(),
  accountId: id,
  toAccountId: optionalId,
  categoryId: optionalId,
  description: text(120),
  frequency: z.enum(["weekly", "monthly", "yearly"]),
  startDate: isoDate,
  endDate: optionalDate,
}).superRefine((v, ctx) => {
  if (v.type === "transfer" && (!v.toAccountId || v.toAccountId === v.accountId)) ctx.addIssue({ code: "custom", path: ["toAccountId"], message: "יש לבחור חשבון יעד אחר" });
  if (v.type !== "transfer" && !v.categoryId) ctx.addIssue({ code: "custom", path: ["categoryId"], message: "יש לבחור קטגוריה" });
  if (v.endDate && v.endDate < v.startDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: "תאריך הסיום לפני ההתחלה" });
});
export type RecurringInput = z.input<typeof recurringSchema>;

export const rateSchema = z.object({
  currency: currency.refine((c) => c !== "ILS", "השער הוא ביחס לשקל"),
  rate: z.string().trim().transform((v, ctx) => {
    const r = Number(v);
    if (!/^\d+(\.\d{1,10})?$/.test(v) || !(r > 0) || r >= 1_000_000) { ctx.addIssue({ code: "custom", message: "שער לא תקין" }); return z.NEVER; }
    return v;
  }),
  asOf: isoDate,
});
export type RateInput = z.input<typeof rateSchema>;

export const profileSchema = z.object({ displayName: text(80), monthlySavingsTarget: optionalMoney() });
export type ProfileInput = z.input<typeof profileSchema>;

export const authSchema = z.object({
  email: z.email("כתובת אימייל לא תקינה").max(254),
  password: z.string().min(8, "לפחות 8 תווים").max(72, "עד 72 תווים"),
});
export const emailSchema = z.object({ email: z.email("כתובת אימייל לא תקינה").max(254) });
export const passwordSchema = z.object({ password: z.string().min(8, "לפחות 8 תווים").max(72, "עד 72 תווים") });
