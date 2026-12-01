"use client";
import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { profileSchema, rateSchema, categorySchema, passwordSchema, type ProfileInput, type RateInput, type CategoryInput } from "@/lib/validation/schemas";
import { deleteCategory, deleteRate, saveCategory, saveProfile, saveRate, setCategoryArchived } from "@/app/actions/finance";
import { updatePassword } from "@/app/actions/auth";
import { minorToInput } from "@/lib/finance/money";
import type { Category, ExchangeRate } from "@/lib/finance/types";
import { Field, NativeSelect, handleResult } from "./form-bits";
import { cn } from "@/lib/utils";

export function ProfileForm({ displayName, target }: { displayName: string | null; target: number | null }) {
  const [pending, start] = useTransition();
  const form = useForm<ProfileInput>({ resolver: zodResolver(profileSchema) as never, defaultValues: { displayName: displayName ?? "", monthlySavingsTarget: target != null ? minorToInput(target) : "" } });
  const submit = form.handleSubmit(() => start(async () => { handleResult(await saveProfile(form.getValues()), form.setError); }));
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end" noValidate>
      <Field label="שם לתצוגה" htmlFor="p-name"><Input id="p-name" {...form.register("displayName")} /></Field>
      <Field label="יעד חיסכון חודשי (₪)" error={form.formState.errors.monthlySavingsTarget?.message} htmlFor="p-target" hint="משמש לתובנת פער החיסכון"><Input id="p-target" inputMode="decimal" {...form.register("monthlySavingsTarget")} /></Field>
      <Button type="submit" disabled={pending} className="sm:mb-5">שמירה</Button>
    </form>
  );
}

export function PasswordForm() {
  const [pending, start] = useTransition();
  const form = useForm<{ password: string }>({ resolver: zodResolver(passwordSchema) as never, defaultValues: { password: "" } });
  const submit = form.handleSubmit((v) => start(async () => { if (handleResult(await updatePassword(v), form.setError)) form.reset(); }));
  return (
    <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-start" noValidate>
      <Field label="סיסמה חדשה" error={form.formState.errors.password?.message} className="flex-1" htmlFor="pw"><Input id="pw" type="password" dir="ltr" autoComplete="new-password" {...form.register("password")} /></Field>
      <Button type="submit" variant="secondary" disabled={pending} className="sm:mt-6">עדכון סיסמה</Button>
    </form>
  );
}

export function RatesPanel({ rates, today }: { rates: ExchangeRate[]; today: string }) {
  const [pending, start] = useTransition();
  const form = useForm<RateInput>({ resolver: zodResolver(rateSchema) as never, defaultValues: { currency: "USD", rate: "", asOf: today } });
  const { errors } = form.formState;
  const submit = form.handleSubmit(() => start(async () => { if (handleResult(await saveRate(form.getValues()), form.setError)) form.reset({ ...form.getValues(), rate: "" }); }));
  const byCur = new Map<string, ExchangeRate[]>();
  for (const r of [...rates].sort((a, b) => b.asOf.localeCompare(a.asOf))) byCur.set(r.currency, [...(byCur.get(r.currency) ?? []), r]);
  return (
    <div className="space-y-5">
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[8rem_1fr_1fr_auto] sm:items-start" noValidate>
        <Field label="מטבע" error={errors.currency?.message} htmlFor="fx-cur"><NativeSelect id="fx-cur" {...form.register("currency")}><option value="USD">USD</option><option value="EUR">EUR</option><option value="GBP">GBP</option></NativeSelect></Field>
        <Field label="שער (₪ ליחידה)" error={errors.rate?.message} htmlFor="fx-rate"><Input id="fx-rate" inputMode="decimal" placeholder="3.65" {...form.register("rate")} /></Field>
        <Field label="נכון לתאריך" error={errors.asOf?.message} htmlFor="fx-date"><Input id="fx-date" type="date" {...form.register("asOf")} /></Field>
        <Button type="submit" disabled={pending} className="sm:mt-6"><Plus className="size-4" />שמירת שער</Button>
      </form>
      {byCur.size === 0 ? <p className="text-sm text-muted-foreground">אין שערים. חשבונות, נכסים והתחייבויות במט״ח לא ייכללו בשווי הנקי עד שיוזן שער.</p> : (
        <div className="grid gap-4 sm:grid-cols-3">
          {[...byCur.entries()].map(([cur, list]) => (
            <div key={cur} className="rounded-xl border p-4">
              <p className="mb-2 flex items-baseline justify-between"><span className="font-medium">{cur}</span><span className="num text-lg">{list[0].rateToBase}</span></p>
              <ul className="space-y-1 text-xs text-muted-foreground">
                {list.slice(0, 6).map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2">
                    <span className="num">{r.asOf.split("-").reverse().join("/")}</span><span className="num">{r.rateToBase}</span>
                    <button className="text-muted-foreground hover:text-loss" aria-label={`מחיקת שער ${cur} מ-${r.asOf}`} disabled={pending} onClick={() => { if (confirm("למחוק את השער? תנועות שכבר נרשמו שומרות את השער שלהן.")) start(async () => { handleResult(await deleteRate(r.id)); }); }}><Trash2 className="size-3" /></button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">כל תנועה במט״ח שומרת את השער שבו נרשמה, כך ששער חדש לא משנה היסטוריה. יתרות ושווי מחושבים לפי השער האחרון שקדם לתאריך.</p>
    </div>
  );
}

export function CategoriesPanel({ categories, usage }: { categories: Category[]; usage: Record<string, number> }) {
  const [kind, setKind] = useState<"expense" | "income">("expense");
  const [edit, setEdit] = useState<{ item?: Category; parentId?: string } | null>(null);
  const [pending, start] = useTransition();
  const top = categories.filter((c) => c.kind === kind && !c.parentId);
  const row = (c: Category, isSub = false) => (
    <li key={c.id} className={cn("flex items-center gap-2 py-2", isSub && "ps-6", c.archived && "opacity-50")}>
      {!isSub && <i className="size-2.5 rounded-full" style={{ background: c.color ?? "var(--chart-2)" }} aria-hidden />}
      <span className={cn("flex-1 text-sm", isSub && "text-muted-foreground")}>{c.name}{c.systemKey && <span className="ms-2 text-[10px] text-muted-foreground">מערכת</span>}</span>
      <span className="num text-xs text-muted-foreground">{usage[c.id] ?? 0}</span>
      {!isSub && !c.archived && <Button variant="ghost" size="icon" className="size-7" aria-label={`תת-קטגוריה ל${c.name}`} onClick={() => setEdit({ parentId: c.id })}><Plus className="size-3.5" /></Button>}
      <Button variant="ghost" size="icon" className="size-7" aria-label={`עריכת ${c.name}`} onClick={() => setEdit({ item: c })}><Pencil className="size-3.5" /></Button>
      {!c.systemKey && <Button variant="ghost" size="icon" className="size-7" aria-label={c.archived ? "החזרה" : "הסתרה"} disabled={pending} onClick={() => start(async () => { handleResult(await setCategoryArchived(c.id, !c.archived)); })}>{c.archived ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />}</Button>}
      {!c.systemKey && !usage[c.id] && <Button variant="ghost" size="icon" className="size-7 hover:text-loss" aria-label={`מחיקת ${c.name}`} disabled={pending} onClick={() => { if (confirm(`למחוק את "${c.name}"${!isSub ? " ואת תתי-הקטגוריות שלה" : ""}?`)) start(async () => { handleResult(await deleteCategory(c.id)); }); }}><Trash2 className="size-3.5" /></Button>}
    </li>
  );
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex gap-1 rounded-lg bg-muted p-1">
          {(["expense", "income"] as const).map((k) => <button key={k} onClick={() => setKind(k)} aria-pressed={kind === k} className={cn("rounded-md px-3 py-1 text-xs", kind === k ? "bg-card shadow-sm" : "text-muted-foreground")}>{k === "expense" ? "הוצאות" : "הכנסות"}</button>)}
        </div>
        <Button size="sm" variant="secondary" onClick={() => setEdit({})}><Plus className="size-4" />קטגוריה</Button>
      </div>
      <ul className="divide-y divide-border/60">
        {top.map((c) => [row(c), ...categories.filter((s) => s.parentId === c.id).map((s) => row(s, true))])}
      </ul>
      <p className="mt-2 text-[11px] text-muted-foreground">המספר מימין: כמה תנועות בקטגוריה. קטגוריה עם תנועות אפשר להסתיר, לא למחוק.</p>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>{edit?.item ? "עריכת קטגוריה" : edit?.parentId ? "תת-קטגוריה חדשה" : "קטגוריה חדשה"}</DialogTitle></DialogHeader>
          {edit && <CategoryForm item={edit.item} parentId={edit.parentId} kind={kind} onDone={() => setEdit(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const COLORS = ["#7c8ba1", "#5f9e7f", "#c08a4a", "#5b8fa8", "#a7799b", "#c26d6d", "#4fa3a0", "#8f86c9", "#9a8f6b", "#6a9bc9", "#76858f", "#3f9a73"];

function CategoryForm({ item, parentId, kind, onDone }: { item?: Category; parentId?: string; kind: "income" | "expense"; onDone: () => void }) {
  const [pending, start] = useTransition();
  const form = useForm<CategoryInput>({ resolver: zodResolver(categorySchema) as never, defaultValues: { name: item?.name ?? "", kind: item?.kind ?? kind, parentId: item?.parentId ?? parentId ?? "", color: item?.color ?? COLORS[0], icon: item?.icon ?? "" } });
  const color = useWatch({ control: form.control, name: "color" });
  const submit = form.handleSubmit(() => start(async () => { if (handleResult(await saveCategory(form.getValues(), item?.id), form.setError)) onDone(); }));
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Field label="שם" error={form.formState.errors.name?.message} htmlFor="c-name"><Input id="c-name" autoFocus {...form.register("name")} /></Field>
      {!(item?.parentId ?? parentId) && (
        <fieldset>
          <legend className="mb-2 text-xs text-muted-foreground">צבע</legend>
          <div className="flex flex-wrap gap-2">
            {COLORS.map((c) => <button key={c} type="button" onClick={() => form.setValue("color", c)} aria-label={c} aria-pressed={color === c} className={cn("size-7 rounded-full ring-offset-2 ring-offset-background", color === c && "ring-2 ring-foreground")} style={{ background: c }} />)}
          </div>
        </fieldset>
      )}
      <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onDone}>ביטול</Button><Button type="submit" disabled={pending}>שמירה</Button></div>
    </form>
  );
}
