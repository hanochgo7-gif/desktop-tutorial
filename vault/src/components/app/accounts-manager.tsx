"use client";
import { useEffect, useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Archive, ArchiveRestore, MoreHorizontal, Pencil, Plus, Scale, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { accountSchema, adjustmentSchema, type AccountInput, type AdjustmentInput } from "@/lib/validation/schemas";
import { adjustBalance, deleteAccount, saveAccount, setAccountArchived } from "@/app/actions/finance";
import { formatMoney, minorToInput, SUPPORTED_CURRENCIES, CURRENCY_NAME } from "@/lib/finance/money";
import { fmtDate } from "@/lib/finance/dates";
import type { Account } from "@/lib/finance/types";
import { Field, NativeSelect, handleResult } from "./form-bits";
import { cn } from "@/lib/utils";

export const ACCOUNT_TYPE_LABEL: Record<Account["type"], string> = {
  bank: "חשבון בנק", cash: "מזומן", savings: "חשבון חיסכון", investment: "תיק השקעות", brokerage: "חשבון מסחר",
  deposit: "פיקדון", credit_card: "כרטיס אשראי", other: "חשבון אחר",
};

export interface AccountView extends Account { balanceMinor: number; baseMinor: number | null; lastActivity: string | null; txCount: number }

export function AccountsManager({ accounts, today }: { accounts: AccountView[]; today: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [form, setForm] = useState<{ item?: AccountView } | null>(() => (sp.get("new") === "1" ? {} : null));
  const [adjust, setAdjust] = useState<AccountView | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (sp.get("new") === "1") router.replace("/accounts", { scroll: false });
  }, [sp, router]);

  const live = accounts.filter((a) => !a.archived);
  const archived = accounts.filter((a) => a.archived);
  const groups = Object.entries(ACCOUNT_TYPE_LABEL).map(([type, label]) => ({ type, label, items: live.filter((a) => a.type === type) })).filter((g) => g.items.length);

  const card = (a: AccountView) => (
    <li key={a.id} className={cn("surface flex flex-col gap-4 p-5", a.archived && "opacity-60")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-medium">{a.name}</p>
          <p className="truncate text-xs text-muted-foreground">{[ACCOUNT_TYPE_LABEL[a.type], a.institution, a.currency !== "ILS" ? a.currency : null].filter(Boolean).join(" · ")}</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-8 -me-2 text-muted-foreground" aria-label={`פעולות: ${a.name}`}><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setAdjust(a)}><Scale className="size-4" />התאמת יתרה</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setForm({ item: a })}><Pencil className="size-4" />עריכה</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => start(async () => { handleResult(await setAccountArchived(a.id, !a.archived)); })}>
              {a.archived ? <><ArchiveRestore className="size-4" />החזרה מהארכיון</> : <><Archive className="size-4" />העברה לארכיון</>}
            </DropdownMenuItem>
            {a.txCount === 0 && <><DropdownMenuSeparator /><DropdownMenuItem variant="destructive" onSelect={() => { if (confirm(`למחוק את החשבון "${a.name}"?`)) start(async () => { handleResult(await deleteAccount(a.id)); }); }}><Trash2 className="size-4" />מחיקה</DropdownMenuItem></>}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div>
        <p className={cn("figure text-2xl", a.balanceMinor < 0 && "text-loss")}>{formatMoney(a.balanceMinor, a.currency)}</p>
        {a.currency !== "ILS" && <p className="num mt-0.5 text-xs text-muted-foreground">{a.baseMinor != null ? `≈ ${formatMoney(a.baseMinor, "ILS", { cents: "never" })}` : "אין שער המרה"}</p>}
      </div>
      <p className="mt-auto text-[11px] text-muted-foreground">
        {a.lastActivity ? `תנועה אחרונה: ${fmtDate(a.lastActivity)}` : `יתרת פתיחה מ-${fmtDate(a.openingDate)}`} · {a.txCount} תנועות
      </p>
    </li>
  );

  return (
    <div className="space-y-8">
      <div className="flex justify-end"><Button onClick={() => setForm({})}><Plus className="size-4" />חשבון חדש</Button></div>
      {live.length === 0 && <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">אין עדיין חשבונות. התחילו מחשבון העו״ש, עם היתרה שמופיעה היום באפליקציית הבנק.</p>}
      {groups.map((g) => (
        <section key={g.type} aria-label={g.label}>
          <h2 className="mb-3 text-sm text-muted-foreground">{g.label}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{g.items.map(card)}</ul>
        </section>
      ))}
      {archived.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-muted-foreground">ארכיון ({archived.length})</summary>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{archived.map(card)}</ul>
        </details>
      )}

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{form?.item ? "עריכת חשבון" : "חשבון חדש"}</DialogTitle>
            <DialogDescription>היתרה מחושבת מיתרת הפתיחה ומכל התנועות בחשבון.</DialogDescription>
          </DialogHeader>
          {form && <AccountForm item={form.item} today={today} onDone={() => setForm(null)} />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!adjust} onOpenChange={(o) => !o && setAdjust(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>התאמת יתרה: {adjust?.name}</DialogTitle>
            <DialogDescription>מזינים את היתרה האמיתית מהבנק. ההפרש יירשם כתנועת התאמה מתועדת, שלא נספרת כהכנסה או כהוצאה.</DialogDescription>
          </DialogHeader>
          {adjust && <AdjustForm account={adjust} today={today} onDone={() => setAdjust(null)} />}
        </DialogContent>
      </Dialog>
      {pending && <span className="sr-only" role="status">מעדכן…</span>}
    </div>
  );
}

function AccountForm({ item, today, onDone }: { item?: AccountView; today: string; onDone: () => void }) {
  const [pending, start] = useTransition();
  const form = useForm<AccountInput>({
    resolver: zodResolver(accountSchema) as never,
    defaultValues: item ? {
      name: item.name, type: item.type, institution: item.institution ?? "", currency: item.currency,
      openingBalance: minorToInput(item.openingBalanceMinor), openingDate: item.openingDate, notes: item.notes ?? "",
    } : { name: "", type: "bank", institution: "", currency: "ILS", openingBalance: "0", openingDate: today, notes: "" },
  });
  const { register, formState: { errors } } = form;
  const type = useWatch({ control: form.control, name: "type" });
  const submit = form.handleSubmit(() => start(async () => {
    if (handleResult(await saveAccount(form.getValues(), item?.id), form.setError)) onDone();
  }));
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <Field label="שם" error={errors.name?.message} className="sm:col-span-2" htmlFor="a-name"><Input id="a-name" {...register("name")} placeholder="למשל: עו״ש לאומי" autoFocus /></Field>
      <Field label="סוג" htmlFor="a-type"><NativeSelect id="a-type" {...register("type")}>{Object.entries(ACCOUNT_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></Field>
      <Field label="מוסד פיננסי" htmlFor="a-inst"><Input id="a-inst" {...register("institution")} placeholder="בנק, בית השקעות…" /></Field>
      <Field label="מטבע" error={errors.currency?.message} htmlFor="a-cur" hint={item && item.txCount > 0 ? "לא ניתן לשנות כשיש תנועות" : undefined}>
        <NativeSelect id="a-cur" {...register("currency")}>{SUPPORTED_CURRENCIES.map((c) => <option key={c} value={c}>{c} · {CURRENCY_NAME[c]}</option>)}</NativeSelect>
      </Field>
      <Field label="יתרת פתיחה" error={errors.openingBalance?.message} htmlFor="a-open" hint={type === "credit_card" ? "חוב בכרטיס מזינים במינוס, למשל ‎-2500" : "אפשר במינוס (אוברדרפט)"}>
        <Input id="a-open" inputMode="decimal" {...register("openingBalance")} />
      </Field>
      <Field label="נכון לתאריך" error={errors.openingDate?.message} htmlFor="a-date"><Input id="a-date" type="date" {...register("openingDate")} /></Field>
      <Field label="הערות" className="sm:col-span-2" htmlFor="a-notes"><Textarea id="a-notes" rows={2} {...register("notes")} /></Field>
      <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="ghost" onClick={onDone}>ביטול</Button><Button type="submit" disabled={pending}>{pending ? "שומר…" : "שמירה"}</Button></div>
    </form>
  );
}

function AdjustForm({ account, today, onDone }: { account: AccountView; today: string; onDone: () => void }) {
  const [pending, start] = useTransition();
  const form = useForm<AdjustmentInput>({ resolver: zodResolver(adjustmentSchema) as never, defaultValues: { accountId: account.id, actualBalance: "", date: today, notes: "" } });
  const { register, formState: { errors } } = form;
  const submit = form.handleSubmit(() => start(async () => {
    if (handleResult(await adjustBalance(form.getValues()), form.setError)) onDone();
  }));
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <p className="rounded-lg bg-muted px-3 py-2 text-sm">יתרה לפי המערכת היום: <span className="num font-medium">{formatMoney(account.balanceMinor, account.currency)}</span></p>
      <Field label={`יתרה בפועל (${account.currency})`} error={errors.actualBalance?.message} htmlFor="adj-bal"><Input id="adj-bal" inputMode="decimal" autoFocus {...register("actualBalance")} /></Field>
      <Field label="נכון לתאריך" error={errors.date?.message} htmlFor="adj-date"><Input id="adj-date" type="date" {...register("date")} /></Field>
      <Field label="סיבה (לתיעוד)" htmlFor="adj-notes"><Input id="adj-notes" {...register("notes")} placeholder="למשל: עמלות שלא נרשמו" /></Field>
      <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onDone}>ביטול</Button><Button type="submit" disabled={pending}>{pending ? "שומר…" : "רישום התאמה"}</Button></div>
    </form>
  );
}
