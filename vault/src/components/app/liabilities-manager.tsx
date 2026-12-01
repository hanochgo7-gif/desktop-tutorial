"use client";
import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Archive, ArchiveRestore, MoreHorizontal, Pencil, Plus, Receipt, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { liabilitySchema, paymentSchema, type LiabilityInput, type PaymentInput } from "@/lib/validation/schemas";
import { deleteLiability, recordPayment, saveLiability, setLiabilityArchived } from "@/app/actions/finance";
import { formatMoney, formatPercent, minorToInput, parseMoney, SUPPORTED_CURRENCIES, CURRENCY_NAME } from "@/lib/finance/money";
import { fmtDate } from "@/lib/finance/dates";
import type { Liability, LiabilityPayment } from "@/lib/finance/types";
import { Field, NativeSelect, handleResult } from "./form-bits";
import { cn } from "@/lib/utils";

export const LIABILITY_LABEL: Record<Liability["type"], string> = { loan: "הלוואה", mortgage: "משכנתא", credit: "יתרת אשראי", debt: "חוב", future_payment: "תשלום עתידי", other: "התחייבות אחרת" };
const INTEREST_LABEL: Record<Liability["interestType"], string> = { fixed: "קבועה", variable: "משתנה", prime: "צמודת פריים", cpi_linked: "צמודת מדד", none: "ללא ריבית" };

export interface LiabilityView extends Liability { payments: LiabilityPayment[]; paidPct: number | null }
interface AccountLite { id: string; name: string; currency: string; archived: boolean }

/** Interest for one month on the current balance, as an editable starting point (the lender's statement wins). */
export function estimateMonthlyInterest(l: Liability): number {
  if (!l.interestRate || l.interestType === "none") return 0;
  return Math.round((l.currentBalanceMinor * l.interestRate) / 100 / 12);
}

export function LiabilitiesManager({ items, accounts, today }: { items: LiabilityView[]; accounts: AccountLite[]; today: string }) {
  const [mode, setMode] = useState<{ kind: "new" } | { kind: "edit" | "pay"; l: LiabilityView } | null>(null);
  const [pending, start] = useTransition();
  const close = () => setMode(null);
  const live = items.filter((l) => !l.archived);
  const archived = items.filter((l) => l.archived);

  const card = (l: LiabilityView) => (
    <li key={l.id} className={cn("surface p-5", l.archived && "opacity-60")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{l.name}</p>
          <p className="truncate text-xs text-muted-foreground">{[LIABILITY_LABEL[l.type], l.lender, l.interestRate != null ? `${l.interestRate}% ${INTEREST_LABEL[l.interestType]}` : INTEREST_LABEL[l.interestType]].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex gap-1">
          <Button size="sm" variant="outline" onClick={() => setMode({ kind: "pay", l })} disabled={l.currentBalanceMinor <= 0}><Receipt className="size-3.5" />תשלום</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-8" aria-label={`פעולות: ${l.name}`}><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setMode({ kind: "edit", l })}><Pencil className="size-4" />עריכה</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => start(async () => { handleResult(await setLiabilityArchived(l.id, !l.archived)); })}>{l.archived ? <><ArchiveRestore className="size-4" />החזרה</> : <><Archive className="size-4" />ארכיון</>}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => { if (confirm(`למחוק את "${l.name}"?`)) start(async () => { handleResult(await deleteLiability(l.id)); }); }}><Trash2 className="size-4" />מחיקה</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-[11px] text-muted-foreground">יתרה</p><p className="figure text-2xl">{formatMoney(l.currentBalanceMinor, l.currency, { cents: "never" })}</p></div>
        <div className="text-left text-xs text-muted-foreground">מתוך <span className="num">{formatMoney(l.originalAmountMinor, l.currency, { cents: "never" })}</span></div>
      </div>
      {l.paidPct != null && (
        <div className="mt-3">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(l.paidPct * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="שולם"><div className="h-full rounded-full bg-gain" style={{ width: `${Math.min(100, l.paidPct * 100)}%` }} /></div>
          <p className="mt-1 text-[11px] text-muted-foreground">{formatPercent(l.paidPct, 0)} שולמו</p>
        </div>
      )}
      <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
        <div><dt className="text-[11px] text-muted-foreground">תשלום חודשי</dt><dd className="num">{l.monthlyPaymentMinor ? formatMoney(l.monthlyPaymentMinor, l.currency, { cents: "never" }) : "—"}</dd></div>
        <div><dt className="text-[11px] text-muted-foreground">תשלום קרוב</dt><dd className={cn(l.nextPaymentDate && l.nextPaymentDate < today && "text-warn")}>{l.nextPaymentDate ? fmtDate(l.nextPaymentDate) : "—"}</dd></div>
        <div><dt className="text-[11px] text-muted-foreground">סיום</dt><dd>{l.endDate ? fmtDate(l.endDate) : "—"}</dd></div>
      </dl>
      {l.payments.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-xs text-muted-foreground">תשלומים ({l.payments.length})</summary>
          <ul className="mt-2 divide-y divide-border/70">
            {[...l.payments].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 24).map((p) => (
              <li key={p.id} className="flex justify-between py-1.5 text-xs"><span className="num text-muted-foreground">{p.date.split("-").reverse().join("/")}</span>
                <span>קרן <span className="num">{formatMoney(p.principalMinor, l.currency)}</span> · ריבית <span className="num">{formatMoney(p.interestMinor, l.currency)}</span></span></li>
            ))}
          </ul>
          <p className="mt-1 text-[11px] text-muted-foreground">כדי לבטל תשלום, מוחקים את התנועה שלו במסך התנועות.</p>
        </details>
      )}
    </li>
  );

  return (
    <div>
      <div className="mb-4 flex justify-end"><Button onClick={() => setMode({ kind: "new" })}><Plus className="size-4" />התחייבות חדשה</Button></div>
      {live.length === 0 ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">אין התחייבויות. אם יש הלוואה, משכנתא או חוב, הוסיפו אותם כדי שהשווי הנקי יהיה מדויק.</p>
        : <ul className="grid gap-4 lg:grid-cols-2">{live.map(card)}</ul>}
      {archived.length > 0 && <details className="mt-6"><summary className="cursor-pointer text-sm text-muted-foreground">ארכיון ({archived.length})</summary><ul className="mt-3 grid gap-4 lg:grid-cols-2">{archived.map(card)}</ul></details>}

      <Dialog open={!!mode} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{mode?.kind === "new" ? "התחייבות חדשה" : mode?.kind === "edit" ? "עריכת התחייבות" : `תשלום: ${mode && "l" in mode ? mode.l.name : ""}`}</DialogTitle>
            {mode?.kind === "pay" && <DialogDescription>הקרן מקטינה את ההתחייבות ולא נספרת כהוצאה. הריבית נרשמת כהוצאה בקטגוריית ״ריבית ועמלות״.</DialogDescription>}
          </DialogHeader>
          {(mode?.kind === "new" || mode?.kind === "edit") && <LiabilityForm item={mode.kind === "edit" ? mode.l : undefined} onDone={close} />}
          {mode?.kind === "pay" && <PaymentForm l={mode.l} accounts={accounts} today={today} onDone={close} />}
        </DialogContent>
      </Dialog>
      {pending && <span className="sr-only" role="status">מעדכן…</span>}
    </div>
  );
}

function LiabilityForm({ item, onDone }: { item?: LiabilityView; onDone: () => void }) {
  const [pending, start] = useTransition();
  const form = useForm<LiabilityInput>({
    resolver: zodResolver(liabilitySchema) as never,
    defaultValues: item ? {
      name: item.name, type: item.type, lender: item.lender ?? "", currency: item.currency, originalAmount: minorToInput(item.originalAmountMinor),
      currentBalance: minorToInput(item.currentBalanceMinor), interestRate: item.interestRate?.toString() ?? "", interestType: item.interestType,
      startDate: item.startDate ?? "", endDate: item.endDate ?? "", monthlyPayment: item.monthlyPaymentMinor != null ? minorToInput(item.monthlyPaymentMinor) : "",
      nextPaymentDate: item.nextPaymentDate ?? "", notes: item.notes ?? "",
    } : { name: "", type: "loan", lender: "", currency: "ILS", originalAmount: "", currentBalance: "", interestRate: "", interestType: "fixed", startDate: "", endDate: "", monthlyPayment: "", nextPaymentDate: "", notes: "" },
  });
  const { register, formState: { errors } } = form;
  const submit = form.handleSubmit(() => start(async () => { if (handleResult(await saveLiability(form.getValues(), item?.id), form.setError)) onDone(); }));
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <Field label="שם" error={errors.name?.message} className="sm:col-span-2" htmlFor="l-name"><Input id="l-name" autoFocus {...register("name")} placeholder="למשל: משכנתא, הלוואת רכב" /></Field>
      <Field label="סוג" htmlFor="l-type"><NativeSelect id="l-type" {...register("type")}>{Object.entries(LIABILITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></Field>
      <Field label="גורם מלווה" htmlFor="l-lender"><Input id="l-lender" {...register("lender")} /></Field>
      <Field label="סכום מקורי" error={errors.originalAmount?.message} htmlFor="l-orig"><Input id="l-orig" inputMode="decimal" {...register("originalAmount")} /></Field>
      <Field label="יתרה נוכחית" error={errors.currentBalance?.message} htmlFor="l-bal" hint={item ? "תשלומים שנרשמו כבר הורידו אותה. שינוי ידני מתועד ביומן." : undefined}><Input id="l-bal" inputMode="decimal" {...register("currentBalance")} /></Field>
      <Field label="ריבית שנתית (%)" error={errors.interestRate?.message} htmlFor="l-rate"><Input id="l-rate" inputMode="decimal" {...register("interestRate")} placeholder="4.5" /></Field>
      <Field label="סוג ריבית" htmlFor="l-itype"><NativeSelect id="l-itype" {...register("interestType")}>{Object.entries(INTEREST_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></Field>
      <Field label="מטבע" htmlFor="l-cur"><NativeSelect id="l-cur" {...register("currency")}>{SUPPORTED_CURRENCIES.map((c) => <option key={c} value={c}>{c} · {CURRENCY_NAME[c]}</option>)}</NativeSelect></Field>
      <Field label="תשלום חודשי" error={errors.monthlyPayment?.message} htmlFor="l-pay"><Input id="l-pay" inputMode="decimal" {...register("monthlyPayment")} /></Field>
      <Field label="מועד התחלה" error={errors.startDate?.message} htmlFor="l-start"><Input id="l-start" type="date" {...register("startDate")} /></Field>
      <Field label="מועד סיום" error={errors.endDate?.message} htmlFor="l-end"><Input id="l-end" type="date" {...register("endDate")} /></Field>
      <Field label="תשלום קרוב" error={errors.nextPaymentDate?.message} htmlFor="l-next"><Input id="l-next" type="date" {...register("nextPaymentDate")} /></Field>
      <Field label="הערות" className="sm:col-span-2" htmlFor="l-notes"><Textarea id="l-notes" rows={2} {...register("notes")} /></Field>
      <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="ghost" onClick={onDone}>ביטול</Button><Button type="submit" disabled={pending}>{pending ? "שומר…" : "שמירה"}</Button></div>
    </form>
  );
}

function PaymentForm({ l, accounts, today, onDone }: { l: LiabilityView; accounts: AccountLite[]; today: string; onDone: () => void }) {
  const [pending, start] = useTransition();
  const options = accounts.filter((a) => !a.archived && a.currency === l.currency);
  const interest = estimateMonthlyInterest(l);
  const principal = l.monthlyPaymentMinor ? Math.max(0, Math.min(l.currentBalanceMinor, l.monthlyPaymentMinor - interest)) : 0;
  const form = useForm<PaymentInput>({ resolver: zodResolver(paymentSchema) as never, defaultValues: { liabilityId: l.id, accountId: options[0]?.id ?? "", principal: principal ? minorToInput(principal) : "", interest: minorToInput(interest), date: l.nextPaymentDate && l.nextPaymentDate <= today ? l.nextPaymentDate : today, notes: "" } });
  const { register, formState: { errors } } = form;
  const p = parseMoney(useWatch({ control: form.control, name: "principal" }) ?? "") ?? 0;
  const i = parseMoney(useWatch({ control: form.control, name: "interest" }) ?? "") ?? 0;
  const submit = form.handleSubmit(() => start(async () => { if (handleResult(await recordPayment(form.getValues()), form.setError)) onDone(); }));
  if (!options.length) return <p className="text-sm text-muted-foreground">אין חשבון במטבע {l.currency} לתשלום.</p>;
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <Field label="מחשבון" className="sm:col-span-2" htmlFor="p-acc"><NativeSelect id="p-acc" {...register("accountId")}>{options.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</NativeSelect></Field>
      <Field label="החזר קרן" error={errors.principal?.message} htmlFor="p-pr"><Input id="p-pr" inputMode="decimal" autoFocus {...register("principal")} /></Field>
      <Field label="ריבית" error={errors.interest?.message} htmlFor="p-int" hint={interest ? "הערכה לפי הריבית השנתית. עדיף לפי דף החשבון." : undefined}><Input id="p-int" inputMode="decimal" {...register("interest")} /></Field>
      <Field label="תאריך" error={errors.date?.message} htmlFor="p-date"><Input id="p-date" type="date" {...register("date")} /></Field>
      <div className="flex flex-col justify-end text-sm"><span className="text-xs text-muted-foreground">סה״כ יוצא מהחשבון</span><span className="num text-lg">{formatMoney(p + i, l.currency)}</span></div>
      <p className="text-xs text-muted-foreground sm:col-span-2">יתרה אחרי התשלום: <span className="num">{formatMoney(Math.max(0, l.currentBalanceMinor - p), l.currency)}</span></p>
      <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="ghost" onClick={onDone}>ביטול</Button><Button type="submit" disabled={pending}>{pending ? "שומר…" : "רישום תשלום"}</Button></div>
    </form>
  );
}
