"use client";
import { useMemo, useState, useTransition } from "react";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney, formatPercent, minorToInput, parseMoney } from "@/lib/finance/money";
import { setBudget, setBudgetsBulk } from "@/app/actions/finance";
import type { AlertLevel } from "@/lib/finance/budget";

export interface BudgetRow {
  id: string; name: string; color: string | null; budgetMinor: number | null; spentMinor: number; prevSpentMinor: number;
  changeVsPrev: number | null; level: AlertLevel; averageMinor: number | null;
}

const LEVEL_TEXT: Record<AlertLevel, string> = { none: "", ok: "", warn70: "70% נוצלו", warn90: "90% נוצלו", over: "חריגה" };

export function BudgetEditor({ month, rows, totalMinor, explicitTotal }: { month: string; rows: BudgetRow[]; totalMinor: number; explicitTotal: number | null }) {
  const initial = useMemo(() => Object.fromEntries(rows.map((r) => [r.id, r.budgetMinor != null ? minorToInput(r.budgetMinor) : ""])), [rows]);
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [total, setTotal] = useState(explicitTotal != null ? minorToInput(explicitTotal) : "");
  const [pending, start] = useTransition();
  const changed = rows.filter((r) => (values[r.id] ?? "") !== (initial[r.id] ?? ""));
  const invalid = Object.entries(values).filter(([, v]) => v !== "" && (parseMoney(v) == null || (parseMoney(v) ?? 0) < 0)).map(([k]) => k);
  const sumCategories = rows.reduce((s, r) => s + (parseMoney(values[r.id] ?? "") ?? 0), 0);
  const totalParsed = parseMoney(total);

  const suggest = () => {
    const next = { ...values };
    let n = 0;
    for (const r of rows) {
      if (r.averageMinor && !next[r.id]) {
        next[r.id] = minorToInput(Math.ceil(r.averageMinor / 50_00) * 50_00); // round up to the next 50 ₪
        n++;
      }
    }
    setValues(next);
    toast.info(n ? `הוצע תקציב ל-${n} קטגוריות לפי ממוצע 3 החודשים האחרונים. בדקו ושמרו.` : "אין מספיק היסטוריה להצעה בקטגוריות הריקות.");
  };
  const save = () => start(async () => {
    const res = await setBudgetsBulk(month, changed.map((r) => ({ categoryId: r.id, amount: values[r.id] ?? "" })));
    if (res.ok) toast.success(res.message ?? "נשמר"); else toast.error(res.error);
  });
  const saveTotal = () => start(async () => {
    const res = await setBudget({ month, categoryId: "", amount: total });
    if (res.ok) toast.success(res.message ?? "נשמר"); else toast.error(res.error);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3 rounded-xl bg-elevated p-4">
        <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
          תקציב כולל לחודש (לא חובה)
          <Input inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} placeholder={minorToInput(sumCategories)} className="w-44" aria-invalid={total !== "" && totalParsed == null} />
        </label>
        <Button size="sm" variant="secondary" onClick={saveTotal} disabled={pending || (total !== "" && totalParsed == null) || total === (explicitTotal != null ? minorToInput(explicitTotal) : "")}>שמירת תקציב כולל</Button>
        <p className="text-xs text-muted-foreground">
          סכום הקטגוריות: <span className="num text-foreground">{formatMoney(sumCategories, "ILS", { cents: "never" })}</span>
          {totalParsed != null && totalParsed > 0 && sumCategories > totalParsed && <span className="ms-2 text-warn">גבוה מהתקציב הכולל</span>}
        </p>
        <Button size="sm" variant="ghost" className="ms-auto" onClick={suggest}><Sparkles className="size-4" />הצעה לפי ממוצע</Button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b text-xs text-muted-foreground">
              <th className="py-2 text-right font-normal">קטגוריה</th>
              <th className="w-36 py-2 text-right font-normal">תקציב</th>
              <th className="py-2 text-right font-normal">בפועל</th>
              <th className="py-2 text-right font-normal">יתרה</th>
              <th className="w-[26%] py-2 text-right font-normal">ניצול</th>
              <th className="py-2 text-right font-normal">מול חודש קודם</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {rows.map((r) => {
              const b = parseMoney(values[r.id] ?? "");
              const util = b && b > 0 ? r.spentMinor / b : null;
              const level: AlertLevel = b && b > 0 ? (r.spentMinor > b ? "over" : util! >= 0.9 ? "warn90" : util! >= 0.7 ? "warn70" : "ok") : "none";
              return (
                <tr key={r.id} className="align-middle">
                  <td className="py-3">
                    <span className="flex items-center gap-2"><i className="size-2.5 shrink-0 rounded-full" style={{ background: r.color ?? "var(--chart-2)" }} aria-hidden />{r.name}</span>
                  </td>
                  <td className="py-2 pe-3">
                    <Input inputMode="decimal" aria-label={`תקציב ${r.name}`} value={values[r.id] ?? ""} placeholder="—"
                      onChange={(e) => setValues((v) => ({ ...v, [r.id]: e.target.value }))} className={cn("h-8", invalid.includes(r.id) && "border-loss")} />
                  </td>
                  <td className="py-3"><span className="num">{formatMoney(r.spentMinor, "ILS", { cents: "never" })}</span></td>
                  <td className="py-3"><span className={cn("num", b != null && b - r.spentMinor < 0 && "text-loss")}>{b != null ? formatMoney(b - r.spentMinor, "ILS", { cents: "never" }) : "—"}</span></td>
                  <td className="py-3 pe-3">
                    {util != null ? (
                      <div className="flex items-center gap-2">
                        <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(util * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`ניצול ${r.name}`}>
                          <div className={cn("h-full rounded-full", level === "over" ? "bg-loss" : level === "warn90" ? "bg-warn" : level === "warn70" ? "bg-warn/70" : "bg-gain")} style={{ width: `${Math.min(100, util * 100)}%` }} />
                          <i className="absolute inset-y-0 w-px bg-background/80" style={{ right: "70%" }} aria-hidden />
                          <i className="absolute inset-y-0 w-px bg-background/80" style={{ right: "90%" }} aria-hidden />
                        </div>
                        <span className={cn("num w-11 text-xs", level === "over" ? "text-loss" : level.startsWith("warn") ? "text-warn" : "text-muted-foreground")}>{formatPercent(util, 0)}</span>
                      </div>
                    ) : <span className="text-xs text-muted-foreground">ללא תקציב</span>}
                    {LEVEL_TEXT[level] && <span className="sr-only">{LEVEL_TEXT[level]}</span>}
                  </td>
                  <td className="py-3 text-xs">
                    {r.changeVsPrev != null ? <span className={cn("num", r.changeVsPrev > 0.1 ? "text-warn" : r.changeVsPrev < -0.1 ? "text-gain" : "text-muted-foreground")}>{formatPercent(r.changeVsPrev, 0, true)}</span>
                      : <span className="text-muted-foreground">{r.prevSpentMinor === 0 && r.spentMinor > 0 ? "חדש" : "—"}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="sticky bottom-20 z-10 flex items-center justify-between gap-3 rounded-xl border bg-card/95 p-3 backdrop-blur lg:bottom-4">
        <p className="text-sm text-muted-foreground">{changed.length ? `${changed.length} שינויים שלא נשמרו` : `תקציב קטגוריות: ${formatMoney(totalMinor, "ILS", { cents: "never" })}`}</p>
        <div className="flex gap-2">
          {changed.length > 0 && <Button variant="ghost" size="sm" onClick={() => setValues(initial)}>ביטול</Button>}
          <Button size="sm" onClick={save} disabled={pending || !changed.length || invalid.length > 0}>{pending ? "שומר…" : "שמירת תקציב"}</Button>
        </div>
      </div>
    </div>
  );
}
