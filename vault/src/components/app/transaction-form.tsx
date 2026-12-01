"use client";
import { useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Sparkles, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { transactionSchema, type TransactionInput } from "@/lib/validation/schemas";
import { saveTransaction } from "@/app/actions/finance";
import { parseQuickEntry, type QuickDraft } from "@/lib/finance/quick-add";
import { formatMoney, minorToInput, CURRENCY_SYMBOL } from "@/lib/finance/money";
import { addDays } from "@/lib/finance/dates";
import type { Category } from "@/lib/finance/types";
import { CategoryOptions, Field, NativeSelect, handleResult } from "./form-bits";

export interface AccountOption { id: string; name: string; currency: string; type: string; archived: boolean }
export interface TxFormData { accounts: AccountOption[]; categories: Category[]; frequent: { income: string[]; expense: string[] }; today: string }

const LAST_ACCOUNT_KEY = "vault:last-account";
const readLast = () => { try { return localStorage.getItem(LAST_ACCOUNT_KEY); } catch { return null; } };
const writeLast = (id: string) => { try { localStorage.setItem(LAST_ACCOUNT_KEY, id); } catch { /* private mode */ } };

const TYPES = [
  { v: "expense", label: "הוצאה" },
  { v: "income", label: "הכנסה" },
  { v: "transfer", label: "העברה" },
  { v: "refund", label: "החזר" },
] as const;

export function TransactionForm({ data, initial, editId, onDone, quick = true }: {
  data: TxFormData; initial?: Partial<TransactionInput>; editId?: string; onDone?: () => void; quick?: boolean;
}) {
  const accounts = data.accounts.filter((a) => !a.archived || a.id === initial?.accountId);
  // not a transition: the dialog closes as soon as the server confirms, and the screens refresh behind it
  const [pending, setPending] = useState(false);
  const [quickText, setQuickText] = useState("");
  const [draft, setDraft] = useState<QuickDraft | null>(null);

  const form = useForm<TransactionInput>({
    resolver: zodResolver(transactionSchema) as never,
    defaultValues: {
      type: "expense", amount: "", accountId: accounts[0]?.id ?? "", toAccountId: "", toAmount: "", categoryId: "",
      date: data.today, description: "", notes: "", tags: "", repeat: "none", ...initial,
    },
  });
  const { register, handleSubmit, setValue, setError, formState: { errors } } = form;
  const type = useWatch({ control: form.control, name: "type" });
  const accountId = useWatch({ control: form.control, name: "accountId" });
  const toAccountId = useWatch({ control: form.control, name: "toAccountId" });
  const categoryId = useWatch({ control: form.control, name: "categoryId" });

  // smart default: the last account used, for new entries
  useEffect(() => {
    if (editId || initial?.accountId) return;
    const last = readLast();
    if (last && accounts.some((a) => a.id === last)) setValue("accountId", last);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const kind = type === "income" ? "income" : "expense";
  const account = accounts.find((a) => a.id === accountId);
  const toAccount = accounts.find((a) => a.id === toAccountId);
  const crossCurrency = type === "transfer" && account && toAccount && account.currency !== toAccount.currency;
  const frequent = useMemo(() => (kind === "income" ? data.frequent.income : data.frequent.expense)
    .map((id) => data.categories.find((c) => c.id === id)).filter((c): c is Category => !!c && !c.archived).slice(0, 6), [kind, data]);

  // keep the category valid for the type
  useEffect(() => {
    const c = data.categories.find((x) => x.id === categoryId);
    if (c && c.kind !== kind) setValue("categoryId", "");
  }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps

  function parseQuick() {
    if (!quickText.trim()) return;
    const d = parseQuickEntry(quickText, data.categories, data.today, account?.currency ?? "ILS");
    setDraft(d);
  }
  function applyDraft(d: QuickDraft) {
    setValue("type", d.type);
    if (d.amountMinor != null) setValue("amount", minorToInput(d.amountMinor), { shouldValidate: true });
    setValue("date", d.date);
    if (d.categoryId) setValue("categoryId", d.categoryId, { shouldValidate: true });
    if (d.description) setValue("description", d.description);
    if (d.currency && account && d.currency !== account.currency) {
      const match = accounts.find((a) => a.currency === d.currency);
      if (match) setValue("accountId", match.id);
    }
    setDraft(null);
    setQuickText("");
  }

  const onSubmit = handleSubmit(async () => {
    const values = form.getValues();
    setPending(true);
    try {
      const res = await saveTransaction(values, editId);
      if (handleResult(res, setError)) {
        writeLast(values.accountId);
        onDone?.();
      }
    } finally {
      setPending(false);
    }
  });

  const catName = (id: string | null) => data.categories.find((c) => c.id === id)?.name;

  if (!accounts.length) {
    return <p className="text-sm text-muted-foreground">כדי לרשום תנועות צריך קודם ליצור חשבון (עו״ש, מזומן או כרטיס אשראי) במסך החשבונות.</p>;
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {quick && !editId && (
        <div className="rounded-xl border border-dashed bg-elevated p-3">
          <label htmlFor="quick" className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground"><Sparkles className="size-3.5" />הזנה מהירה</label>
          <div className="flex gap-2">
            <Input id="quick" value={quickText} onChange={(e) => { setQuickText(e.target.value); setDraft(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); parseQuick(); } }}
              placeholder="הוצאה | 120 ₪ | מסעדות | היום" autoComplete="off" />
            <Button type="button" variant="secondary" onClick={parseQuick} disabled={!quickText.trim()}><Wand2 className="size-4" />זיהוי</Button>
          </div>
          {draft && (
            <div className="mt-3 rounded-lg border bg-card p-3 text-sm" role="status">
              <p className="mb-2 text-xs text-muted-foreground">זוהה. בדקו ואשרו כדי למלא את הטופס:</p>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
                <div><dt className="text-xs text-muted-foreground">סוג</dt><dd>{TYPES.find((t) => t.v === draft.type)?.label}</dd></div>
                <div><dt className="text-xs text-muted-foreground">סכום</dt><dd className={cn(!draft.recognized.amount && "text-warn")}>{draft.amountMinor != null ? formatMoney(draft.amountMinor, draft.currency ?? "ILS") : "לא זוהה"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">קטגוריה</dt><dd className={cn(!draft.recognized.category && "text-warn")}>{catName(draft.categoryId) ?? "לא זוהתה"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">תאריך</dt><dd className="num">{draft.date.split("-").reverse().join("/")}</dd></div>
              </dl>
              <div className="mt-3 flex gap-2">
                <Button type="button" size="sm" onClick={() => applyDraft(draft)}>מילוי הטופס</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>ביטול</Button>
              </div>
            </div>
          )}
        </div>
      )}

      <div role="radiogroup" aria-label="סוג תנועה" className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">
        {TYPES.map((t) => (
          <button key={t.v} type="button" role="radio" aria-checked={type === t.v} disabled={!!editId && (t.v === "transfer") !== (initial?.type === "transfer")}
            onClick={() => setValue("type", t.v)}
            className={cn("rounded-md px-2 py-1.5 text-sm transition-colors disabled:opacity-40", type === t.v ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={`סכום${account ? ` (${CURRENCY_SYMBOL[account.currency] ?? account.currency})` : ""}`} error={errors.amount?.message} htmlFor="amount">
          <Input id="amount" inputMode="decimal" autoComplete="off" placeholder="0.00" className="text-lg" autoFocus={!quick || !!editId} {...register("amount")} aria-invalid={!!errors.amount} />
        </Field>
        <Field label="תאריך" error={errors.date?.message} htmlFor="date">
          <div className="flex gap-1.5">
            <Input id="date" type="date" {...register("date")} aria-invalid={!!errors.date} />
            <Button type="button" variant="outline" size="sm" className="h-9 shrink-0" onClick={() => setValue("date", data.today)}>היום</Button>
            <Button type="button" variant="outline" size="sm" className="h-9 shrink-0" onClick={() => setValue("date", addDays(data.today, -1))}>אתמול</Button>
          </div>
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={type === "transfer" ? "מחשבון" : type === "income" || type === "refund" ? "לחשבון" : "מחשבון"} error={errors.accountId?.message} htmlFor="accountId">
          <NativeSelect id="accountId" {...register("accountId")} invalid={!!errors.accountId}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.currency !== "ILS" ? ` (${a.currency})` : ""}</option>)}
          </NativeSelect>
        </Field>
        {type === "transfer" ? (
          <Field label="לחשבון" error={errors.toAccountId?.message} htmlFor="toAccountId">
            <NativeSelect id="toAccountId" {...register("toAccountId")} invalid={!!errors.toAccountId}>
              <option value="">בחירה…</option>
              {accounts.filter((a) => a.id !== accountId).map((a) => <option key={a.id} value={a.id}>{a.name}{a.currency !== "ILS" ? ` (${a.currency})` : ""}</option>)}
            </NativeSelect>
          </Field>
        ) : (
          <Field label="קטגוריה" error={errors.categoryId?.message} htmlFor="categoryId">
            <NativeSelect id="categoryId" {...register("categoryId")} invalid={!!errors.categoryId}>
              <option value="">בחירה…</option>
              <CategoryOptions categories={data.categories} kind={kind} />
            </NativeSelect>
          </Field>
        )}
      </div>

      {crossCurrency && (
        <Field label={`הסכום שנכנס ל${toAccount!.name} (${toAccount!.currency})`} error={errors.toAmount?.message} htmlFor="toAmount" hint="בהעברה בין מטבעות רושמים את הסכום שהתקבל בפועל">
          <Input id="toAmount" inputMode="decimal" {...register("toAmount")} />
        </Field>
      )}

      {type !== "transfer" && frequent.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="קטגוריות שכיחות">
          {frequent.map((c) => (
            <button key={c.id} type="button" onClick={() => setValue("categoryId", c.id, { shouldValidate: true })}
              className={cn("rounded-full border px-2.5 py-1 text-xs transition-colors", categoryId === c.id ? "border-primary bg-primary/15 text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {c.name}
            </button>
          ))}
        </div>
      )}

      <Field label="תיאור" error={errors.description?.message} htmlFor="description">
        <Input id="description" maxLength={120} placeholder={type === "income" ? "למשל: משכורת נובמבר" : "למשל: סופר שבועי"} {...register("description")} />
      </Field>

      <details className="group rounded-lg border px-3 py-2 [&_summary]:cursor-pointer">
        <summary className="text-sm text-muted-foreground">הערות, תגיות{!editId && " וחזרה"}</summary>
        <div className="mt-3 flex flex-col gap-4">
          <Field label="הערות" error={errors.notes?.message} htmlFor="notes"><Textarea id="notes" rows={2} maxLength={1000} {...register("notes")} /></Field>
          <Field label="תגיות (מופרדות בפסיק)" error={errors.tags?.message} htmlFor="tags"><Input id="tags" placeholder="חופשה, עבודה" {...register("tags")} /></Field>
          {!editId && type !== "refund" && (
            <Field label="חזרה" htmlFor="repeat" hint="תנועה חוזרת נרשמת אוטומטית בכל מחזור">
              <NativeSelect id="repeat" {...register("repeat")}>
                <option value="none">חד-פעמית</option>
                <option value="monthly">כל חודש</option>
                <option value="weekly">כל שבוע</option>
                <option value="yearly">כל שנה</option>
              </NativeSelect>
            </Field>
          )}
        </div>
      </details>

      <div className="flex items-center justify-end gap-2 pt-1">
        {onDone && <Button type="button" variant="ghost" onClick={onDone}>ביטול</Button>}
        <Button type="submit" disabled={pending} className="min-w-28">{pending ? "שומר…" : editId ? "שמירת שינויים" : "שמירה"}</Button>
      </div>
    </form>
  );
}
