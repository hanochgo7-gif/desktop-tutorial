"use client";
import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { MoreHorizontal, Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { recurringSchema, type RecurringInput } from "@/lib/validation/schemas";
import { deleteRecurring, saveRecurring, setRecurringActive } from "@/app/actions/finance";
import { formatMoney, minorToInput } from "@/lib/finance/money";
import { fmtDate } from "@/lib/finance/dates";
import type { Account, Category, RecurringTransaction } from "@/lib/finance/types";
import { CategoryOptions, Field, NativeSelect, handleResult } from "./form-bits";
import { EmptyState } from "./page-header";
import { cn } from "@/lib/utils";

const FREQ = { weekly: "כל שבוע", monthly: "כל חודש", yearly: "כל שנה" } as const;

export function RecurringPanel({ items, accounts, categories, today, monthlyIncome, monthlyExpense }: {
  items: RecurringTransaction[]; accounts: Account[]; categories: Category[]; today: string; monthlyIncome: number; monthlyExpense: number;
}) {
  const [edit, setEdit] = useState<{ item?: RecurringTransaction } | null>(null);
  const [pending, start] = useTransition();
  const name = (id: string | null) => categories.find((c) => c.id === (id ?? ""))?.name;
  const acc = (id: string | null) => accounts.find((a) => a.id === id);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          קבועות פעילות בחודש: הכנסות <span className="num text-foreground">{formatMoney(monthlyIncome, "ILS", { cents: "never" })}</span> · הוצאות <span className="num text-foreground">{formatMoney(monthlyExpense, "ILS", { cents: "never" })}</span>
        </p>
        <Button size="sm" onClick={() => setEdit({})} disabled={!accounts.length}><Plus className="size-4" />תנועה קבועה</Button>
      </div>
      {items.length === 0 ? (
        <EmptyState icon={<Repeat />} title="אין תנועות קבועות">שכירות, משכורת, מנויים והוראות קבע נרשמים אוטומטית בכל מחזור ונכנסים לתחזית החודש.</EmptyState>
      ) : (
        <ul className="divide-y divide-border/70">
          {items.map((r) => (
            <li key={r.id} className={cn("flex items-center gap-3 py-3", !r.active && "opacity-55")}>
              <Repeat className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{r.description || name(r.categoryId) || "העברה"}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {FREQ[r.frequency]} · {acc(r.accountId)?.name}{r.toAccountId ? ` ← ${acc(r.toAccountId)?.name}` : ""} · {r.active ? `הבא: ${fmtDate(r.nextDate)}` : "מושהה"}{r.endDate ? ` · עד ${fmtDate(r.endDate)}` : ""}
                </p>
              </div>
              <span className={cn("num text-sm", r.type === "income" && "text-gain")}>{formatMoney(r.type === "expense" ? -r.amountMinor : r.amountMinor, acc(r.accountId)?.currency ?? "ILS", { sign: r.type === "income" })}</span>
              <Switch checked={r.active} disabled={pending} aria-label={r.active ? "השהיה" : "הפעלה"} onCheckedChange={(v) => start(async () => { const res = await setRecurringActive(r.id, v); if (!res.ok) toast.error(res.error); })} />
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-8" aria-label="פעולות"><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setEdit({ item: r })}><Pencil className="size-4" />עריכה</DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onSelect={() => { if (confirm("למחוק את התנועה הקבועה? תנועות שכבר נרשמו יישארו.")) start(async () => { const res = await deleteRecurring(r.id); handleResult(res); }); }}><Trash2 className="size-4" />מחיקה</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>{edit?.item ? "עריכת תנועה קבועה" : "תנועה קבועה חדשה"}</DialogTitle></DialogHeader>
          {edit && <RecurringForm item={edit.item} accounts={accounts} categories={categories} today={today} onDone={() => setEdit(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RecurringForm({ item, accounts, categories, today, onDone }: { item?: RecurringTransaction; accounts: Account[]; categories: Category[]; today: string; onDone: () => void }) {
  const [pending, start] = useTransition();
  const form = useForm<RecurringInput>({
    resolver: zodResolver(recurringSchema) as never,
    defaultValues: item ? {
      type: item.type, amount: minorToInput(item.amountMinor), accountId: item.accountId, toAccountId: item.toAccountId ?? "",
      categoryId: item.subcategoryId ?? item.categoryId ?? "", description: item.description ?? "", frequency: item.frequency,
      startDate: item.startDate, endDate: item.endDate ?? "",
    } : { type: "expense", amount: "", accountId: accounts.find((a) => !a.archived)?.id ?? "", toAccountId: "", categoryId: "", description: "", frequency: "monthly", startDate: today, endDate: "" },
  });
  const { register, formState: { errors } } = form;
  const type = useWatch({ control: form.control, name: "type" });
  const live = accounts.filter((a) => !a.archived);
  const submit = form.handleSubmit(() => start(async () => {
    const res = await saveRecurring(form.getValues(), item?.id);
    if (handleResult(res, form.setError)) onDone();
  }));
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      {item ? <Field label="סוג"><p className="flex h-9 items-center text-sm">{type === "income" ? "הכנסה" : type === "transfer" ? "העברה" : "הוצאה"}</p></Field>
        : <Field label="סוג" htmlFor="r-type"><NativeSelect id="r-type" {...register("type")}><option value="expense">הוצאה</option><option value="income">הכנסה</option><option value="transfer">העברה</option></NativeSelect></Field>}
      <Field label="סכום" error={errors.amount?.message} htmlFor="r-amount"><Input id="r-amount" inputMode="decimal" {...register("amount")} /></Field>
      <Field label={type === "income" ? "לחשבון" : "מחשבון"} error={errors.accountId?.message} htmlFor="r-acc"><NativeSelect id="r-acc" {...register("accountId")}>{live.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</NativeSelect></Field>
      {type === "transfer"
        ? <Field label="לחשבון" error={errors.toAccountId?.message} htmlFor="r-to"><NativeSelect id="r-to" {...register("toAccountId")}><option value="">בחירה…</option>{live.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</NativeSelect></Field>
        : <Field label="קטגוריה" error={errors.categoryId?.message} htmlFor="r-cat"><NativeSelect id="r-cat" {...register("categoryId")}><option value="">בחירה…</option><CategoryOptions categories={categories} kind={type === "income" ? "income" : "expense"} /></NativeSelect></Field>}
      <Field label="תיאור" className="sm:col-span-2" htmlFor="r-desc"><Input id="r-desc" {...register("description")} placeholder="למשל: שכירות" /></Field>
      <Field label="תדירות" htmlFor="r-freq"><NativeSelect id="r-freq" {...register("frequency")}><option value="monthly">כל חודש</option><option value="weekly">כל שבוע</option><option value="yearly">כל שנה</option></NativeSelect></Field>
      <Field label="החל מ" error={errors.startDate?.message} htmlFor="r-start" hint={item ? "שינוי לא משנה תנועות שכבר נרשמו" : "תנועות עד היום יירשמו מיד"}><Input id="r-start" type="date" {...register("startDate")} readOnly={!!item} /></Field>
      <Field label="עד (לא חובה)" error={errors.endDate?.message} htmlFor="r-end"><Input id="r-end" type="date" {...register("endDate")} /></Field>
      <div className="flex items-end justify-end gap-2 sm:col-span-2"><Button type="button" variant="ghost" onClick={onDone}>ביטול</Button><Button type="submit" disabled={pending}>{pending ? "שומר…" : "שמירה"}</Button></div>
    </form>
  );
}
