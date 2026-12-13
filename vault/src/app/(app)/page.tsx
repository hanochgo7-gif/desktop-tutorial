import Link from "next/link";
import { ArrowLeft, Landmark, Plus, TrendingUp, Wallet } from "lucide-react";
import { loadDataset } from "@/lib/data/load";
import { cashFlow, dataStart, monthFlow, monthlySeries, netWorthAt, netWorthSeries, emergencyCushionMonths } from "@/lib/finance/engine";
import { addMonths, fmtMonth, fmtMonthShort, monthEnd, monthKey, monthRange, resolvePeriod, type PeriodKey } from "@/lib/finance/dates";
import { formatMoney, formatPercent } from "@/lib/finance/money";
import { generateInsights } from "@/lib/finance/insights";
import { Money } from "@/components/app/money";
import { EmptyState, Section } from "@/components/app/page-header";
import { PeriodPicker } from "@/components/app/period-picker";
import { InsightCard } from "@/components/app/insight-card";
import { AddTxButton } from "@/components/app/shell";
import { CategoryDonut, IncomeExpenseChart, NetWorthChart, SavingsChart } from "@/components/app/charts";
import { TxList } from "@/components/app/tx-list";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata = { title: "סקירה כללית" };

const PERIODS: PeriodKey[] = ["month", "3m", "6m", "12m", "custom"];

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const { ds, today } = await loadDataset();
  const key = (PERIODS.includes(sp.period as PeriodKey) ? sp.period : "month") as PeriodKey;
  const period = resolvePeriod(key, today, { from: sp.from as string | undefined, to: sp.to as string | undefined });
  const cur = monthKey(today);

  const hasAnything = ds.accounts.length + ds.assets.length + ds.liabilities.length > 0;
  if (!hasAnything) return <Onboarding />;

  const nw = netWorthAt(ds, today);
  const nwPrev = netWorthAt(ds, monthEnd(addMonths(cur, -1)));
  const start = dataStart(ds);
  const hadPrev = !!start && start <= monthEnd(addMonths(cur, -1));
  const nwChange = nw.netWorthMinor - nwPrev.netWorthMinor;

  const flow = cashFlow(ds, period.from, period.to);
  const month = monthFlow(ds, cur, today);
  const cushion = emergencyCushionMonths(ds, today);

  // trend charts: the selected months, at least 6 for context, never before the first data
  const chartMonths = (period.months.length >= 3 ? period.months : monthRange(addMonths(cur, -5), cur))
    .filter((m) => !start || m >= start.slice(0, 7));
  const series = monthlySeries(ds, chartMonths);
  const nwSeries = netWorthSeries(ds, chartMonths, today);
  const savings: { label: string; net: number; cumulative: number; rate: number | null }[] = [];
  for (const p of series) savings.push({ label: fmtMonthShort(p.month), net: p.netMinor, cumulative: (savings.at(-1)?.cumulative ?? 0) + p.netMinor, rate: p.savingsRate });

  const slices = [...flow.byCategory.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([id, value]) => {
    const c = ds.categories.find((x) => x.id === id);
    return { id, name: c?.name ?? "ללא קטגוריה", value, color: c?.color ?? "var(--chart-2)" };
  });
  const expenseTotal = slices.reduce((s, x) => s + x.value, 0);
  const insights = generateInsights(ds, today);
  const recent = ds.transactions.slice(0, 6);
  const contextNote = period.months.length < 3 ? "6 החודשים האחרונים" : period.label;

  return (
    <div className="space-y-6">
      <div className="rise flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <p className="text-sm text-muted-foreground">{fmtMonth(cur)}</p>
          <h1 className="font-display text-[1.75rem] font-medium md:text-[2.125rem]">סקירה כללית</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PeriodPicker value={key} from={period.from} to={period.to} />
          <AddTxButton className="hidden md:inline-flex" />
        </div>
      </div>

      {nw.missingRates.length > 0 && (
        <p role="alert" className="rounded-lg border border-warn/40 bg-warn/10 px-4 py-2.5 text-sm">
          חסר שער המרה ל-{nw.missingRates.join(", ")}. החזקות במטבע הזה לא נכללות בשווי הנקי עד שתזינו שער ב<Link href="/settings#rates" className="underline">הגדרות</Link>.
        </p>
      )}

      {/* snapshot */}
      <section className="rise rise-2 grid gap-4 lg:grid-cols-[1.35fr_1fr]" aria-label="תמונת מצב">
        <div className="surface relative overflow-hidden p-6 md:p-7">
          <div className="pointer-events-none absolute -top-24 -left-24 size-72 rounded-full bg-gain/[0.07] blur-3xl" aria-hidden />
          <p className="text-sm text-muted-foreground">שווי נקי כולל</p>
          <p className="mt-2 text-[2.6rem] leading-none md:text-[3.25rem]"><Money minor={nw.netWorthMinor} display cents="never" /></p>
          <p className="mt-3 text-sm text-muted-foreground">
            {hadPrev ? <><Money minor={nwChange} tone="auto" sign cents="never" /> מסוף החודש הקודם{nwPrev.netWorthMinor > 0 && <> · <span className={cn("num", nwChange >= 0 ? "text-gain" : "text-loss")}>{formatPercent(nwChange / nwPrev.netWorthMinor, 1, true)}</span></>}</> : "אין עדיין נתונים לחודש הקודם להשוואה"}
            {nw.approximate && <span className="ms-2 text-warn">· שערי המרה משוערים</span>}
          </p>
          <div className="hairline my-6" />
          <dl className="grid grid-cols-3 gap-4">
            <div><dt className="text-xs text-muted-foreground">נכסים</dt><dd className="mt-1 text-lg"><Money minor={nw.assetsMinor} display cents="never" /></dd></div>
            <div><dt className="text-xs text-muted-foreground">התחייבויות</dt><dd className="mt-1 text-lg"><Money minor={nw.liabilitiesMinor} display cents="never" /></dd></div>
            <div><dt className="text-xs text-muted-foreground">כסף נזיל</dt><dd className="mt-1 text-lg"><Money minor={nw.liquidMinor} display cents="never" /></dd>
              <p className="mt-1 text-[11px] text-muted-foreground">{cushion.months != null ? `כרית ל-${cushion.months.toFixed(1)} חודשים` : "כרית ביטחון: צריך היסטוריית הוצאות"}</p></div>
          </dl>
        </div>

        <div className="surface flex flex-col p-6 md:p-7">
          <div className="flex items-baseline justify-between">
            <p className="text-sm text-muted-foreground">{key === "month" ? "החודש עד היום" : period.label}</p>
            <span className="text-xs text-muted-foreground num">{period.from.split("-").reverse().join("/")} – {period.to.split("-").reverse().join("/")}</span>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5">
            <div><dt className="text-xs text-muted-foreground">הכנסות</dt><dd className="mt-1 text-xl"><Money minor={flow.incomeMinor} display cents="never" /></dd></div>
            <div><dt className="text-xs text-muted-foreground">הוצאות</dt><dd className="mt-1 text-xl"><Money minor={flow.expenseMinor} display cents="never" /></dd></div>
            <div><dt className="text-xs text-muted-foreground">חיסכון נטו</dt><dd className="mt-1 text-xl"><Money minor={flow.netMinor} display tone="auto" cents="never" sign /></dd></div>
            <div><dt className="text-xs text-muted-foreground">שיעור חיסכון</dt><dd className="mt-1 text-xl"><span className={cn("figure", flow.savingsRate == null ? "text-muted-foreground" : flow.savingsRate >= 0 ? "text-gain" : "text-loss")}>{formatPercent(flow.savingsRate, 0)}</span></dd></div>
          </dl>
          {flow.savingsRate != null && (
            <div className="mt-5" aria-hidden>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div className={cn("h-full rounded-full", flow.savingsRate >= 0 ? "bg-gain" : "bg-loss")} style={{ width: `${Math.min(100, Math.abs(flow.savingsRate) * 100)}%` }} />
              </div>
            </div>
          )}
          {flow.transactionCount === 0 && <p className="mt-4 text-xs text-muted-foreground">אין תנועות בתקופה הזו.</p>}
          {(flow.realizedGainsMinor !== 0 || flow.refundsMinor > 0) && (
            <p className="mt-auto pt-4 text-xs text-muted-foreground">
              {flow.refundsMinor > 0 && <>כולל החזרים של {formatMoney(flow.refundsMinor, "ILS", { cents: "never" })}. </>}
              {flow.realizedGainsMinor !== 0 && <>רווח הון ממומש (לא נספר כהכנסה): {formatMoney(flow.realizedGainsMinor, "ILS", { cents: "never", sign: true })}.</>}
            </p>
          )}
        </div>
      </section>

      {/* charts */}
      <div className="rise rise-3 grid gap-4 lg:grid-cols-2">
        <Section title="שווי נקי לאורך זמן" description={`סוף כל חודש · ${contextNote}`}>
          {nwSeries.length >= 2 ? (
            <NetWorthChart data={nwSeries.map((p, i) => ({ label: fmtMonthShort(chartMonths[i]), value: p.netWorthMinor, assets: p.assetsMinor, liabilities: p.liabilitiesMinor }))} />
          ) : <ChartEmpty text="הגרף יופיע אחרי חודש שני של נתונים." />}
        </Section>
        <Section title="הכנסות מול הוצאות" description={contextNote}>
          {series.some((p) => p.hasData) ? <IncomeExpenseChart data={series.map((p) => ({ label: fmtMonthShort(p.month), income: p.incomeMinor, expense: p.expenseMinor }))} />
            : <ChartEmpty text="אין עדיין הכנסות או הוצאות להצגה." />}
        </Section>
        <Section title="התפלגות הוצאות" description={period.label}>
          {slices.length ? <CategoryDonut data={slices} total={expenseTotal} /> : <ChartEmpty text="אין הוצאות בתקופה הזו." />}
        </Section>
        <Section title="חיסכון חודשי" description={`חיסכון נטו בכל חודש והמצטבר · ${contextNote}`}>
          {series.some((p) => p.hasData) ? <SavingsChart data={savings} /> : <ChartEmpty text="החיסכון החודשי יחושב מההכנסות וההוצאות." />}
        </Section>
      </div>

      <div className="rise rise-4 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Section title="תובנות" actions={insights.length > 4 ? <Button asChild variant="ghost" size="sm"><Link href="/insights">כל התובנות ({insights.length})<ArrowLeft className="size-3.5" /></Link></Button> : undefined}>
          {insights.length ? (
            <div className="flex flex-col gap-3">{insights.slice(0, 4).map((i) => <InsightCard key={i.id} insight={i} />)}</div>
          ) : (
            <EmptyState title="אין עדיין מספיק נתונים לתובנות" className="py-8">
              תובנות מופיעות אחרי שיש היסטוריה של כמה חודשים, תקציב או יעדים. המערכת לא מציגה תובנות בלי בסיס בנתונים.
            </EmptyState>
          )}
        </Section>
        <Section title="תנועות אחרונות" actions={<Button asChild variant="ghost" size="sm"><Link href="/transactions">הכול<ArrowLeft className="size-3.5" /></Link></Button>}>
          {recent.length ? <TxList transactions={recent} accounts={ds.accounts} categories={ds.categories} compact /> : (
            <EmptyState title="עוד אין תנועות" className="py-8" action={<AddTxButton size="sm" />}>הוסיפו הכנסה או הוצאה ראשונה.</EmptyState>
          )}
        </Section>
      </div>

      {month.transactionCount > 0 && key !== "month" && (
        <p className="text-center text-xs text-muted-foreground">החודש עד היום: הכנסות {formatMoney(month.incomeMinor, "ILS", { cents: "never" })} · הוצאות {formatMoney(month.expenseMinor, "ILS", { cents: "never" })}</p>
      )}
    </div>
  );
}

function ChartEmpty({ text }: { text: string }) {
  return <div className="flex h-[200px] items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">{text}</div>;
}

function Onboarding() {
  const steps = [
    { icon: Landmark, title: "חשבון ראשון", text: "עו״ש, מזומן או כרטיס אשראי, עם היתרה הנוכחית שלו.", href: "/accounts?new=1", cta: "יצירת חשבון" },
    { icon: TrendingUp, title: "נכסים והתחייבויות", text: "חסכונות, השקעות, דירה, הלוואות ומשכנתא, כדי לראות שווי נקי אמיתי.", href: "/assets", cta: "לנכסים" },
    { icon: Wallet, title: "תקציב חודשי", text: "קובעים כמה מותר להוציא בכל קטגוריה ומקבלים התראות.", href: "/budget", cta: "לתקציב" },
  ];
  return (
    <div className="mx-auto max-w-3xl py-6 md:py-12">
      <p className="text-sm font-semibold tracking-[0.36em] text-gain" dir="ltr">VAULT</p>
      <h1 className="mt-3 font-display text-4xl leading-tight font-medium md:text-5xl">נתחיל מהתמונה המלאה.</h1>
      <p className="mt-4 max-w-xl text-muted-foreground">
        כל מספר במערכת מחושב מהנתונים שלכם בלבד. אין כאן נתוני דמה, ולכן המסך יתמלא ברגע שתזינו את החשבון הראשון.
      </p>
      <ol className="mt-10 grid gap-4 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title} className="surface flex flex-col p-5">
            <span className="text-xs text-muted-foreground num">0{i + 1}</span>
            <s.icon className="mt-4 size-5 text-gain" />
            <h2 className="mt-3 font-medium">{s.title}</h2>
            <p className="mt-1 flex-1 text-sm text-muted-foreground">{s.text}</p>
            <Button asChild variant={i === 0 ? "default" : "secondary"} size="sm" className="mt-5 self-start"><Link href={s.href}>{i === 0 && <Plus className="size-4" />}{s.cta}</Link></Button>
          </li>
        ))}
      </ol>
    </div>
  );
}
