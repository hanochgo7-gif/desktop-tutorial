"use client";
import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { MoreHorizontal, Pencil, Plus, Target, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { goalSchema, type GoalInput } from "@/lib/validation/schemas";
import { deleteGoal, saveGoal } from "@/app/actions/finance";
import { formatMoney, formatPercent, minorToInput } from "@/lib/finance/money";
import { fmtDate, fmtMonth } from "@/lib/finance/dates";
import type { Goal } from "@/lib/finance/types";
import type { GoalProgress } from "@/lib/finance/goals";
import { Field, NativeSelect, handleResult } from "./form-bits";
import { EmptyState } from "./page-header";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<Goal["kind"], string> = { net_worth: "הון עצמי (שווי נקי)", savings: "חיסכון", emergency_fund: "קרן חירום", purchase: "רכישה (דירה, רכב…)", debt_payoff: "סגירת התחייבות", investment: "השקעה", other: "אחר" };
const STATUS_LABEL: Record<Goal["status"], string> = { active: "פעיל", achieved: "הושג", paused: "מושהה", cancelled: "בוטל" };
const SOURCE_LABEL: Record<GoalProgress["source"], string> = { manual: "עדכון ידני", net_worth: "מחושב מהשווי הנקי", account: "מחושב מיתרת החשבון", liability: "מחושב מתשלומי ההתחייבות" };

interface Lite { id: string; name: string }

function Ring({ pct }: { pct: number }) {
  const r = 26, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, pct));
  return (
    <svg viewBox="0 0 64 64" className="size-16 -rotate-90" aria-hidden>
      <circle cx="32" cy="32" r={r} fill="none" stroke="var(--muted)" strokeWidth="5" />
      <circle cx="32" cy="32" r={r} fill="none" stroke={pct >= 1 ? "var(--gold)" : "var(--gain)"} strokeWidth="5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)} className="transition-[stroke-dashoffset] duration-700" />
    </svg>
  );
}

export function GoalsManager({ progress, accounts, liabilities }: { progress: GoalProgress[]; accounts: Lite[]; liabilities: Lite[] }) {
  const [mode, setMode] = useState<{ item?: Goal } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <div className="mb-4 flex justify-end"><Button onClick={() => setMode({})}><Plus className="size-4" />יעד חדש</Button></div>
      {progress.length === 0 ? (
        <EmptyState icon={<Target />} title="אין עדיין יעדים" action={<Button size="sm" onClick={() => setMode({})}>יצירת יעד</Button>}>
          הון עצמי של 500,000 ₪, קרן חירום, חיסכון לדירה או סגירת הלוואה. יעד שמקושר לחשבון או לשווי הנקי מתעדכן לבד.
        </EmptyState>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {progress.map((p) => {
            const g = p.goal;
            return (
              <li key={g.id} className={cn("surface p-5", g.status !== "active" && "opacity-75")}>
                <div className="flex items-start gap-4">
                  <div className="relative shrink-0">
                    <Ring pct={p.percent} />
                    <span className="num absolute inset-0 flex items-center justify-center text-xs">{formatPercent(Math.min(p.percent, 9.99), 0)}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{g.name}</p>
                        <p className="text-xs text-muted-foreground">{KIND_LABEL[g.kind]} · {STATUS_LABEL[g.status]}{g.targetDate ? ` · עד ${fmtDate(g.targetDate)}` : ""}</p>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-8" aria-label={`פעולות: ${g.name}`}><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setMode({ item: g })}><Pencil className="size-4" />עריכה ועדכון</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onSelect={() => { if (confirm(`למחוק את היעד "${g.name}"?`)) start(async () => { handleResult(await deleteGoal(g.id)); }); }}><Trash2 className="size-4" />מחיקה</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                    <p className="mt-3 text-sm"><span className="figure text-xl">{formatMoney(p.currentMinor, "ILS", { cents: "never" })}</span> <span className="text-muted-foreground">מתוך {formatMoney(p.targetMinor, "ILS", { cents: "never" })}</span></p>
                    <p className="text-[11px] text-muted-foreground">{SOURCE_LABEL[p.source]}</p>
                  </div>
                </div>
                <dl className="mt-4 grid grid-cols-3 gap-3 border-t pt-4 text-sm">
                  <div><dt className="text-[11px] text-muted-foreground">נותר</dt><dd className="num">{formatMoney(p.remainingMinor, "ILS", { cents: "never" })}</dd></div>
                  <div><dt className="text-[11px] text-muted-foreground">קצב {p.paceSource === "measured" ? "בפועל" : p.paceSource === "planned" ? "מתוכנן" : ""}</dt><dd className={cn("num", p.paceMinorPerMonth != null && p.paceMinorPerMonth < 0 && "text-loss")}>{p.paceMinorPerMonth != null ? `${formatMoney(p.paceMinorPerMonth, "ILS", { cents: "never" })}/ח׳` : "—"}</dd></div>
                  <div><dt className="text-[11px] text-muted-foreground">צפי השלמה</dt><dd className={cn(p.onTrack === false && "text-warn", p.percent >= 1 && "text-gain")}>{p.percent >= 1 ? "הושג" : p.forecastDate ? fmtMonth(p.forecastDate) : "אין מספיק נתונים"}</dd></div>
                </dl>
                {p.requiredPerMonthMinor != null && p.onTrack === false && (
                  <p className="mt-3 rounded-lg bg-warn/10 px-3 py-2 text-xs text-warn">כדי להגיע בזמן צריך {formatMoney(p.requiredPerMonthMinor, "ILS", { cents: "never" })} בחודש.</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={!!mode} onOpenChange={(o) => !o && setMode(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{mode?.item ? "עריכת יעד" : "יעד חדש"}</DialogTitle><DialogDescription>יעד מקושר מחושב אוטומטית מהנתונים. יעד ידני מעדכנים כאן.</DialogDescription></DialogHeader>
          {mode && <GoalForm item={mode.item} accounts={accounts} liabilities={liabilities} onDone={() => setMode(null)} />}
        </DialogContent>
      </Dialog>
      {pending && <span className="sr-only" role="status">מעדכן…</span>}
    </div>
  );
}

function GoalForm({ item, accounts, liabilities, onDone }: { item?: Goal; accounts: Lite[]; liabilities: Lite[]; onDone: () => void }) {
  const [pending, start] = useTransition();
  const form = useForm<GoalInput>({
    resolver: zodResolver(goalSchema) as never,
    defaultValues: item ? {
      name: item.name, kind: item.kind, target: minorToInput(item.targetMinor), current: minorToInput(item.currentMinor), targetDate: item.targetDate ?? "",
      monthlyContribution: item.monthlyContributionMinor != null ? minorToInput(item.monthlyContributionMinor) : "", status: item.status,
      linkedAccountId: item.linkedAccountId ?? "", linkedLiabilityId: item.linkedLiabilityId ?? "", notes: item.notes ?? "",
    } : { name: "", kind: "savings", target: "", current: "0", targetDate: "", monthlyContribution: "", status: "active", linkedAccountId: "", linkedLiabilityId: "", notes: "" },
  });
  const { register, formState: { errors } } = form;
  const kind = useWatch({ control: form.control, name: "kind" });
  const linked = useWatch({ control: form.control, name: "linkedAccountId" });
  const auto = kind === "net_worth" || kind === "debt_payoff" || !!linked;
  const submit = form.handleSubmit(() => start(async () => { if (handleResult(await saveGoal(form.getValues(), item?.id), form.setError)) onDone(); }));
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <Field label="שם היעד" error={errors.name?.message} className="sm:col-span-2" htmlFor="g-name"><Input id="g-name" autoFocus {...register("name")} placeholder="למשל: קרן חירום" /></Field>
      <Field label="סוג" htmlFor="g-kind"><NativeSelect id="g-kind" {...register("kind")}>{Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></Field>
      <Field label="סטטוס" htmlFor="g-status"><NativeSelect id="g-status" {...register("status")}>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></Field>
      {kind === "debt_payoff" ? (
        <Field label="ההתחייבות לסגירה" error={errors.linkedLiabilityId?.message} className="sm:col-span-2" htmlFor="g-liab"><NativeSelect id="g-liab" {...register("linkedLiabilityId")}><option value="">בחירה…</option>{liabilities.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</NativeSelect></Field>
      ) : kind !== "net_worth" && (
        <Field label="קישור לחשבון (לא חובה)" className="sm:col-span-2" htmlFor="g-acc" hint="יעד מקושר מתקדם לפי יתרת החשבון"><NativeSelect id="g-acc" {...register("linkedAccountId")}><option value="">ללא, עדכון ידני</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</NativeSelect></Field>
      )}
      <Field label={kind === "debt_payoff" ? "סכום לסגירה" : "סכום היעד"} error={errors.target?.message} htmlFor="g-target"><Input id="g-target" inputMode="decimal" {...register("target")} /></Field>
      {!auto ? <Field label="סכום נוכחי" error={errors.current?.message} htmlFor="g-cur"><Input id="g-cur" inputMode="decimal" {...register("current")} /></Field>
        : <div className="flex items-end pb-2 text-xs text-muted-foreground">הסכום הנוכחי יחושב אוטומטית.</div>}
      <Field label="תאריך יעד" error={errors.targetDate?.message} htmlFor="g-date"><Input id="g-date" type="date" {...register("targetDate")} /></Field>
      <Field label="הפקדה חודשית מתוכננת" error={errors.monthlyContribution?.message} htmlFor="g-monthly"><Input id="g-monthly" inputMode="decimal" {...register("monthlyContribution")} /></Field>
      <Field label="הערות" className="sm:col-span-2" htmlFor="g-notes"><Textarea id="g-notes" rows={2} {...register("notes")} /></Field>
      <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="ghost" onClick={onDone}>ביטול</Button><Button type="submit" disabled={pending}>{pending ? "שומר…" : "שמירה"}</Button></div>
    </form>
  );
}
