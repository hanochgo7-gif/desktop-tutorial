import { loadDataset } from "@/lib/data/load";
import { averageMonthlyIncome, monthFlow, monthlyDebtService, netWorthAt, toBase } from "@/lib/finance/engine";
import { monthKey } from "@/lib/finance/dates";
import { formatPercent } from "@/lib/finance/money";
import { PageHeader } from "@/components/app/page-header";
import { Money } from "@/components/app/money";
import { LiabilitiesManager, type LiabilityView } from "@/components/app/liabilities-manager";
import { cn } from "@/lib/utils";

export const metadata = { title: "התחייבויות והלוואות" };

export default async function LiabilitiesPage() {
  const { ds, today } = await loadDataset();
  const nw = netWorthAt(ds, today);
  const items: LiabilityView[] = ds.liabilities.map((l) => ({
    ...l, payments: ds.payments.filter((p) => p.liabilityId === l.id),
    paidPct: l.originalAmountMinor > 0 ? Math.max(0, (l.originalAmountMinor - l.currentBalanceMinor) / l.originalAmountMinor) : null,
  }));
  const formal = ds.liabilities.reduce((s, l) => s + toBase(ds, l.currentBalanceMinor, l.currency, today).baseMinor, 0);
  const service = monthlyDebtService(ds, today);
  const income = averageMonthlyIncome(ds, monthKey(today), 3);
  const ratio = income ? service / income : null;
  const interestThisMonth = monthFlow(ds, monthKey(today), today).interestMinor;

  return (
    <div>
      <PageHeader title="התחייבויות והלוואות" description="הלוואות, משכנתאות, חובות ותשלומים עתידיים. יתרות שליליות בחשבונות (כמו כרטיס אשראי) נספרות גם הן כהתחייבות." />
      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="surface p-4"><p className="text-xs text-muted-foreground">סך ההתחייבויות</p><p className="mt-1 text-xl"><Money minor={nw.liabilitiesMinor} display cents="never" /></p>
          {nw.liabilitiesMinor !== formal && <p className="mt-1 text-[11px] text-muted-foreground">כולל <Money minor={nw.liabilitiesMinor - formal} cents="never" /> יתרות שליליות בחשבונות</p>}</div>
        <div className="surface p-4"><p className="text-xs text-muted-foreground">תשלומים חודשיים</p><p className="mt-1 text-xl"><Money minor={service} display cents="never" /></p></div>
        <div className="surface p-4"><p className="text-xs text-muted-foreground">מתוך ההכנסה</p><p className={cn("mt-1 figure text-xl", ratio != null && ratio >= 0.4 ? "text-loss" : ratio != null && ratio >= 0.3 ? "text-warn" : "")}>{formatPercent(ratio, 0)}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">{income ? "מול הכנסה ממוצעת ב-3 חודשים" : "צריך היסטוריית הכנסות"}</p></div>
        <div className="surface p-4"><p className="text-xs text-muted-foreground">ריבית ששולמה החודש</p><p className="mt-1 text-xl"><Money minor={interestThisMonth} display cents="never" /></p></div>
      </div>
      <LiabilitiesManager items={items} accounts={ds.accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency, archived: a.archived }))} today={today} />
    </div>
  );
}
