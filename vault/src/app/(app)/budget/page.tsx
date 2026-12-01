import Link from "next/link";
import { ChevronLeft, ChevronRight, Info } from "lucide-react";
import { loadDataset } from "@/lib/data/load";
import { budgetReport, FORECAST_MIN_DAYS } from "@/lib/finance/budget";
import { averageByCategory } from "@/lib/finance/averages";
import { addMonths, daysInMonth, fmtMonth, monthKey } from "@/lib/finance/dates";
import { formatMoney, formatPercent } from "@/lib/finance/money";
import { PageHeader, Section } from "@/components/app/page-header";
import { Money } from "@/components/app/money";
import { BudgetEditor, type BudgetRow } from "@/components/app/budget-editor";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata = { title: "תקציב חודשי" };

export default async function BudgetPage({ searchParams }: PageProps<"/budget">) {
  const sp = await searchParams;
  const { ds, today } = await loadDataset();
  const cur = monthKey(today);
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : cur;
  const r = budgetReport(ds, month, today);
  const avg = averageByCategory(ds, month, 3);
  const inProgress = month === cur;
  const isFuture = month > cur;
  const remaining = r.totalBudgetMinor - r.comparedSpentMinor;
  const daysLeft = inProgress ? daysInMonth(month) - Number(today.slice(8, 10)) + 1 : 0;

  const lineFor = new Map(r.lines.map((l) => [l.category.id, l]));
  const unb = new Map(r.unbudgeted.map((u) => [u.category.id, u]));
  const rows: BudgetRow[] = ds.categories.filter((c) => c.kind === "expense" && !c.parentId && !c.archived).map((c) => {
    const l = lineFor.get(c.id);
    return {
      id: c.id, name: c.name, color: c.color, budgetMinor: l?.budgetMinor ?? null, spentMinor: l?.spentMinor ?? unb.get(c.id)?.spentMinor ?? 0,
      prevSpentMinor: l?.prevSpentMinor ?? 0, changeVsPrev: l?.changeVsPrev ?? null, level: l?.level ?? "none", averageMinor: avg.get(c.id) ?? null,
    };
  });
  // previous-month comparison for unbudgeted categories too
  const prev = budgetReport(ds, addMonths(month, -1), today);
  for (const row of rows) {
    if (lineFor.has(row.id)) continue;
    const p = prev.lines.find((x) => x.category.id === row.id)?.spentMinor ?? prev.unbudgeted.find((x) => x.category.id === row.id)?.spentMinor ?? 0;
    row.prevSpentMinor = p;
    row.changeVsPrev = p > 0 ? (row.spentMinor - p) / p : null;
  }
  const categoriesTotal = r.lines.reduce((s, l) => s + l.budgetMinor, 0);
  const levelColor = r.totalLevel === "over" ? "bg-loss" : r.totalLevel === "warn90" ? "bg-warn" : r.totalLevel === "warn70" ? "bg-warn/70" : "bg-gain";
  const util = r.totalBudgetMinor > 0 ? r.comparedSpentMinor / r.totalBudgetMinor : null;

  return (
    <div className="space-y-5">
      <PageHeader title="תקציב חודשי" description="קובעים תקציב לכל קטגוריה. תקציב של חודש ממשיך לחודשים הבאים עד שמשנים אותו."
        actions={
          <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
            <Button asChild variant="ghost" size="icon" className="size-8"><Link href={`/budget?month=${addMonths(month, -1)}`} aria-label="החודש הקודם"><ChevronRight className="size-4" /></Link></Button>
            <span className="min-w-28 text-center text-sm">{fmtMonth(month)}</span>
            <Button asChild variant="ghost" size="icon" className="size-8"><Link href={`/budget?month=${addMonths(month, 1)}`} aria-label="החודש הבא"><ChevronLeft className="size-4" /></Link></Button>
          </div>
        } />

      {r.budgets.inherited && (
        <p className="flex items-center gap-2 rounded-lg border bg-elevated px-4 py-2.5 text-sm text-muted-foreground">
          <Info className="size-4 shrink-0" />התקציב לחודש הזה מבוסס על {fmtMonth(r.budgets.sourceMonth!)}. שינוי ושמירה ייצרו תקציב נפרד לחודש הזה.
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <div className="surface p-5 md:col-span-2">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs text-muted-foreground">{r.comparesAll ? "כל ההוצאות" : "הוצאות בקטגוריות עם תקציב"} {inProgress ? "עד היום" : "בחודש"}</p>
              <p className="mt-1 text-3xl"><Money minor={r.comparedSpentMinor} display cents="never" /></p>
            </div>
            <div className="text-left">
              <p className="text-xs text-muted-foreground">מתוך תקציב</p>
              <p className="mt-1 text-xl"><Money minor={r.totalBudgetMinor} display cents="never" /></p>
            </div>
          </div>
          {r.totalBudgetMinor > 0 ? (
            <>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", levelColor)} style={{ width: `${Math.min(100, (util ?? 0) * 100)}%` }} /></div>
              <div className="mt-3 flex flex-wrap justify-between gap-2 text-sm">
                <span className={cn(remaining < 0 ? "text-loss" : "text-muted-foreground")}>{remaining >= 0 ? <>נותרו <Money minor={remaining} cents="never" /></> : <>חריגה של <Money minor={-remaining} cents="never" /></>} · {formatPercent(util, 0)} נוצלו</span>
                {inProgress && remaining > 0 && <span className="text-muted-foreground">כ-<Money minor={Math.floor(remaining / Math.max(daysLeft, 1))} cents="never" /> ליום ב-{daysLeft} הימים שנותרו</span>}
              </div>
            </>
          ) : null}
          {r.totalBudgetMinor > 0 && !r.comparesAll && r.unbudgetedSpentMinor !== 0 && (
            <p className="mt-2 text-xs text-muted-foreground">ועוד <Money minor={r.unbudgetedSpentMinor} cents="never" /> בקטגוריות בלי תקציב · סה״כ הוצאות <Money minor={r.totalSpentMinor} cents="never" /></p>
          )}
          {r.totalBudgetMinor <= 0 && (
            <p className="mt-4 text-sm text-muted-foreground">עוד לא הוגדר תקציב. הזינו סכומים בטבלה, או השתמשו בהצעה לפי ממוצע ההוצאות.</p>
          )}
        </div>

        <div className="surface p-5">
          <p className="text-xs text-muted-foreground">תחזית לסוף החודש</p>
          {r.forecast && r.forecast.projectedMinor != null ? (
            <>
              <p className="mt-1 text-2xl"><Money minor={r.forecast.projectedMinor} display cents="never" /></p>
              <p className="mt-1 text-[11px] text-warn">אומדן בלבד</p>
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                ההוצאות עד היום, ועוד קצב ההוצאות השוטפות (כ-{formatMoney(r.forecast.variableRatePerDayMinor, "ILS", { cents: "never" })} ליום ב-{r.forecast.daysElapsed} הימים הראשונים) עד סוף החודש
                {r.forecast.upcomingRecurringMinor > 0 && <>, ועוד {formatMoney(r.forecast.upcomingRecurringMinor, "ILS", { cents: "never" })} הוצאות קבועות שעוד לא חויבו</>}.
              </p>
              {r.totalBudgetMinor > 0 && r.comparesAll && <p className={cn("mt-2 text-sm", r.forecast.projectedMinor > r.totalBudgetMinor ? "text-loss" : "text-gain")}>
                {r.forecast.projectedMinor > r.totalBudgetMinor ? `צפויה חריגה של ${formatMoney(r.forecast.projectedMinor - r.totalBudgetMinor, "ILS", { cents: "never" })}` : "צפוי לעמוד בתקציב"}
              </p>}
            </>
          ) : r.forecast ? (
            <p className="mt-2 text-sm text-muted-foreground">התחזית תוצג אחרי {FORECAST_MIN_DAYS} ימים בחודש. קצב של יום או יומיים לא מספיק לאומדן אמין.</p>
          ) : <p className="mt-2 text-sm text-muted-foreground">{isFuture ? "התחזית תחושב כשהחודש יתחיל." : "החודש הסתיים: מוצגות ההוצאות בפועל."}</p>}
        </div>
      </div>

      <Section title="תקציב לפי קטגוריות" description="התראה ב-70% וב-90% מהתקציב, ובחריגה. ההשוואה לחודש הקודם היא לאותו מספר ימים.">
        <BudgetEditor key={month + JSON.stringify(rows.map((x) => x.budgetMinor))} month={month} rows={rows} totalMinor={categoriesTotal} explicitTotal={r.budgets.totalMinor} />
      </Section>
    </div>
  );
}
