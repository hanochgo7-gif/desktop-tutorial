import Link from "next/link";
import { Download, ListFilter } from "lucide-react";
import { loadDataset } from "@/lib/data/load";
import { filterTransactions, type TxFilter } from "@/lib/finance/filter";
import { cashFlow } from "@/lib/finance/engine";
import { recurringMonthlyTotals } from "@/lib/finance/recurring";
import { PageHeader, Section, EmptyState } from "@/components/app/page-header";
import { TxFilters } from "@/components/app/tx-filters";
import { TxList } from "@/components/app/tx-list";
import { RecurringPanel } from "@/components/app/recurring-panel";
import { AddTxButton } from "@/components/app/shell";
import { Money } from "@/components/app/money";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata = { title: "הכנסות והוצאות" };
const PAGE = 100;

export default async function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const { ds, today } = await loadDataset();
  const tab = str("tab") === "recurring" ? "recurring" : "list";
  const f: TxFilter = { q: str("q"), type: str("type"), category: str("category"), account: str("account"), from: str("from"), to: str("to"), sort: str("sort") };
  const list = filterTransactions(ds.transactions, f, ds.categories);
  const limit = Math.min(Math.max(Number(str("limit")) || PAGE, PAGE), 5000);
  const shown = list.slice(0, limit);
  const flow = cashFlow({ transactions: list, payments: ds.payments }, "0000-01-01", "9999-12-31");
  const rec = recurringMonthlyTotals(ds);
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <div>
      <PageHeader title="הכנסות והוצאות" description="כל התנועות בכל החשבונות. העברות, רכישת נכסים והחזרי קרן לא נספרים כהוצאה."
        actions={<>
          <Button asChild variant="outline" size="sm"><a href={`/api/export/transactions${qs ? `?${qs}` : ""}`}><Download className="size-4" />ייצוא CSV</a></Button>
          <AddTxButton />
        </>} />

      <div className="mb-5 flex gap-1 border-b" role="tablist">
        {[["list", "תנועות"], ["recurring", `קבועות (${ds.recurring.length})`]].map(([k, label]) => (
          <Link key={k} role="tab" aria-selected={tab === k} href={k === "list" ? "/transactions" : "/transactions?tab=recurring"}
            className={cn("-mb-px border-b-2 px-4 py-2.5 text-sm transition-colors", tab === k ? "border-gain text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>{label}</Link>
        ))}
      </div>

      {tab === "recurring" ? (
        <Section>
          <RecurringPanel items={ds.recurring} accounts={ds.accounts} categories={ds.categories} today={today} monthlyIncome={rec.income} monthlyExpense={rec.expense} />
        </Section>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_17rem]">
          <Section className="min-w-0">
            <TxFilters accounts={ds.accounts} categories={ds.categories} />
            <div className="mt-5">
              {ds.transactions.length === 0 ? (
                <EmptyState title="עוד אין תנועות" action={<AddTxButton size="sm" />}>אפשר להקליד בשורה אחת, למשל: ״120 קפה אתמול״.</EmptyState>
              ) : shown.length === 0 ? (
                <EmptyState icon={<ListFilter />} title="אין תנועות שמתאימות לסינון" />
              ) : (
                <>
                  <TxList transactions={shown} accounts={ds.accounts} categories={ds.categories} groupByDay={!f.sort || f.sort.startsWith("date")} />
                  {list.length > shown.length && (
                    <div className="mt-4 text-center">
                      <Button asChild variant="secondary" size="sm"><Link href={`/transactions?${new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) as Record<string, string>, limit: String(limit + PAGE) })}`} scroll={false}>טעינת עוד ({list.length - shown.length})</Link></Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </Section>
          <aside className="space-y-3 lg:sticky lg:top-6 lg:self-start">
            <div className="surface space-y-3 p-5">
              <p className="text-xs text-muted-foreground">בתנועות המסוננות ({list.length})</p>
              <div className="flex justify-between text-sm"><span>הכנסות</span><Money minor={flow.incomeMinor} tone="gain" cents="never" /></div>
              <div className="flex justify-between text-sm"><span>הוצאות</span><Money minor={flow.expenseMinor} cents="never" /></div>
              <div className="hairline" />
              <div className="flex justify-between text-sm font-medium"><span>נטו</span><Money minor={flow.netMinor} tone="auto" sign cents="never" /></div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">בשקלים, לפי שער ההמרה שנשמר בכל תנועה. העברות ותנועות נכסים לא נכללות.</p>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
