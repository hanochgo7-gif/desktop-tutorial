import { loadDataset } from "@/lib/data/load";
import { accountBalance, cashFlow, netWorthAt, toBase, assetCostBasis } from "@/lib/finance/engine";
import { budgetReport } from "@/lib/finance/budget";
import { goalProgress } from "@/lib/finance/goals";
import { generateInsights } from "@/lib/finance/insights";
import { fmtDate, fmtMonth, monthKey, resolvePeriod, type PeriodKey } from "@/lib/finance/dates";
import { formatMoney, formatPercent } from "@/lib/finance/money";
import { PeriodPicker } from "@/components/app/period-picker";
import { PrintButton } from "@/components/app/print-button";
import { ACCOUNT_TYPE_LABEL } from "@/components/app/accounts-manager";
import { ASSET_LABEL } from "@/components/app/assets-manager";
import { LIABILITY_LABEL } from "@/components/app/liabilities-manager";

export const metadata = { title: "דוח פיננסי מסכם" };
const PERIODS: PeriodKey[] = ["month", "3m", "6m", "12m", "custom"];
const M = (m: number, c = "ILS") => formatMoney(m, c, { cents: "never" });

function Table({ head, rows, foot }: { head: string[]; rows: (string | number)[][]; foot?: (string | number)[] }) {
  return (
    <table className="w-full text-sm">
      <thead><tr className="border-b text-xs text-muted-foreground">{head.map((h, i) => <th key={i} className={`py-1.5 font-normal ${i ? "text-left" : "text-right"}`}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-border/50">{r.map((c, j) => <td key={j} className={`py-1.5 ${j ? "num text-left" : ""}`}>{c}</td>)}</tr>)}</tbody>
      {foot && <tfoot><tr className="font-medium">{foot.map((c, j) => <td key={j} className={`pt-2 ${j ? "num text-left" : ""}`}>{c}</td>)}</tr></tfoot>}
    </table>
  );
}

export default async function ReportPage({ searchParams }: PageProps<"/report">) {
  const sp = await searchParams;
  const { ds, today, user } = await loadDataset();
  const key = (PERIODS.includes(sp.period as PeriodKey) ? sp.period : "month") as PeriodKey;
  const period = resolvePeriod(key, today, { from: sp.from as string | undefined, to: sp.to as string | undefined });
  const nw = netWorthAt(ds, today);
  const flow = cashFlow(ds, period.from, period.to);
  const cats = [...flow.byCategory.entries()].filter(([, v]) => v !== 0).sort((a, b) => b[1] - a[1]);
  const incomeCats = [...flow.incomeByCategory.entries()].sort((a, b) => b[1] - a[1]);
  const name = (id: string) => ds.categories.find((c) => c.id === id)?.name ?? "—";
  const budget = budgetReport(ds, monthKey(today), today);
  const goals = ds.goals.filter((g) => g.status === "active").map((g) => goalProgress(ds, g, today));
  const insights = generateInsights(ds, today).filter((i) => i.severity === "critical" || i.severity === "warning");

  return (
    <article className="mx-auto max-w-3xl space-y-8 print:max-w-none">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b pb-6">
        <div>
          <p className="text-xs font-semibold tracking-[0.36em]" dir="ltr">VAULT</p>
          <h1 className="mt-2 font-display text-3xl font-medium">דוח פיננסי מסכם</h1>
          <p className="mt-1 text-sm text-muted-foreground">{period.label} · {fmtDate(period.from)} עד {fmtDate(period.to)} · הופק {fmtDate(today)} · <span dir="ltr">{user.email}</span></p>
        </div>
        <div className="no-print flex flex-wrap gap-2"><PeriodPicker value={key} from={period.from} to={period.to} /><PrintButton /></div>
      </header>

      <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[["שווי נקי", nw.netWorthMinor], ["נכסים", nw.assetsMinor], ["התחייבויות", nw.liabilitiesMinor], ["נזיל", nw.liquidMinor]].map(([l, v]) => (
          <div key={l as string} className="surface p-4"><p className="text-xs text-muted-foreground">{l}</p><p className="figure mt-1 text-xl">{M(v as number)}</p></div>
        ))}
      </section>
      {nw.missingRates.length > 0 && <p className="text-sm text-warn">לא נכללו החזקות ב-{nw.missingRates.join(", ")} (אין שער המרה).</p>}

      <section className="space-y-3">
        <h2 className="font-medium">תזרים בתקופה</h2>
        <Table head={["", "סכום"]} rows={[["הכנסות", M(flow.incomeMinor)], ["הוצאות", M(flow.expenseMinor)], ["  מתוכן ריבית", M(flow.interestMinor)], ["  בניכוי החזרים", M(flow.refundsMinor)]]}
          foot={["חיסכון נטו", `${M(flow.netMinor)} (${formatPercent(flow.savingsRate, 1)})`]} />
        {flow.realizedGainsMinor !== 0 && <p className="text-xs text-muted-foreground">רווח הון ממומש ממכירת נכסים (לא כלול בהכנסות): {M(flow.realizedGainsMinor)}</p>}
      </section>

      <div className="grid gap-8 sm:grid-cols-2">
        <section className="space-y-3"><h2 className="font-medium">הוצאות לפי קטגוריה</h2>
          {cats.length ? <Table head={["קטגוריה", "סכום", "חלק"]} rows={cats.map(([id, v]) => [name(id), M(v), formatPercent(flow.expenseMinor ? v / flow.expenseMinor : null, 0)])} /> : <p className="text-sm text-muted-foreground">אין הוצאות.</p>}
        </section>
        <section className="space-y-3"><h2 className="font-medium">הכנסות לפי מקור</h2>
          {incomeCats.length ? <Table head={["מקור", "סכום"]} rows={incomeCats.map(([id, v]) => [name(id), M(v)])} /> : <p className="text-sm text-muted-foreground">אין הכנסות.</p>}
        </section>
      </div>

      <section className="space-y-3"><h2 className="font-medium">חשבונות</h2>
        <Table head={["חשבון", "סוג", "יתרה", "בשקלים"]} rows={ds.accounts.filter((a) => !a.archived).map((a) => { const b = accountBalance(ds, a); const v = toBase(ds, b, a.currency, today); return [a.name, ACCOUNT_TYPE_LABEL[a.type], formatMoney(b, a.currency), v.missingRate ? "—" : M(v.baseMinor)]; })} />
      </section>
      {ds.assets.some((a) => !a.archived) && <section className="space-y-3"><h2 className="font-medium">נכסים והשקעות</h2>
        <Table head={["נכס", "סוג", "שווי", "עלות"]} rows={ds.assets.filter((a) => !a.archived).map((a) => { const c = assetCostBasis(ds, a); return [a.name, ASSET_LABEL[a.category], M(a.currentValueMinor, a.currency), c != null ? M(c, a.currency) : "—"]; })} />
      </section>}
      {ds.liabilities.some((l) => !l.archived) && <section className="space-y-3"><h2 className="font-medium">התחייבויות</h2>
        <Table head={["התחייבות", "סוג", "יתרה", "תשלום חודשי"]} rows={ds.liabilities.filter((l) => !l.archived).map((l) => [l.name, LIABILITY_LABEL[l.type], M(l.currentBalanceMinor, l.currency), l.monthlyPaymentMinor ? M(l.monthlyPaymentMinor, l.currency) : "—"])} />
      </section>}
      {budget.lines.length > 0 && <section className="space-y-3"><h2 className="font-medium">תקציב {fmtMonth(monthKey(today))}</h2>
        <Table head={["קטגוריה", "תקציב", "בפועל", "ניצול"]} rows={budget.lines.map((l) => [l.category.name, M(l.budgetMinor), M(l.spentMinor), formatPercent(l.utilization, 0)])} foot={["סה״כ", M(budget.totalBudgetMinor), M(budget.totalSpentMinor), formatPercent(budget.totalBudgetMinor ? budget.totalSpentMinor / budget.totalBudgetMinor : null, 0)]} />
      </section>}
      {goals.length > 0 && <section className="space-y-3"><h2 className="font-medium">יעדים</h2>
        <Table head={["יעד", "נוכחי", "יעד", "התקדמות"]} rows={goals.map((p) => [p.goal.name, M(p.currentMinor), M(p.targetMinor), formatPercent(p.percent, 0)])} />
      </section>}
      {insights.length > 0 && <section className="space-y-2"><h2 className="font-medium">נקודות לטיפול</h2>
        <ul className="list-disc space-y-1 ps-5 text-sm">{insights.map((i) => <li key={i.id}>{i.title}. {i.action}</li>)}</ul>
      </section>}
      <p className="border-t pt-4 text-[11px] text-muted-foreground">הסכומים בשקלים. תנועות במט״ח לפי השער שנשמר בכל תנועה; יתרות ושווי לפי השער האחרון שהוזן. העברות, רכישת נכסים והחזרי קרן אינם הוצאות.</p>
    </article>
  );
}
