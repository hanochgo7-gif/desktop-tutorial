import { Suspense } from "react";
import { loadDataset } from "@/lib/data/load";
import { accountBalance, lastActivity, LIQUID_ACCOUNT_TYPES, toBase } from "@/lib/finance/engine";
import { PageHeader } from "@/components/app/page-header";
import { Money } from "@/components/app/money";
import { AccountsManager, type AccountView } from "@/components/app/accounts-manager";

export const metadata = { title: "חשבונות" };

export default async function AccountsPage() {
  const { ds, today } = await loadDataset();
  const views: AccountView[] = ds.accounts.map((a) => {
    const bal = accountBalance(ds, a);
    const v = toBase(ds, bal, a.currency, today);
    return {
      ...a, balanceMinor: bal, baseMinor: v.missingRate ? null : v.baseMinor, lastActivity: lastActivity(ds, a.id),
      txCount: ds.transactions.filter((t) => t.accountId === a.id || t.toAccountId === a.id).length,
    };
  });
  const sum = (pred: (a: AccountView) => boolean) => views.filter(pred).reduce((s, a) => s + (a.baseMinor ?? 0), 0);
  const positive = sum((a) => (a.baseMinor ?? 0) > 0);
  const negative = -sum((a) => (a.baseMinor ?? 0) < 0);
  const liquid = sum((a) => LIQUID_ACCOUNT_TYPES.includes(a.type) && (a.baseMinor ?? 0) > 0);

  return (
    <div>
      <PageHeader title="חשבונות" description="עו״ש, מזומן, חסכונות, השקעות וכרטיסי אשראי. כל יתרה מחושבת מיתרת הפתיחה ומהתנועות, ואפשר להתאים אותה ליתרה בבנק." />
      <div className="mb-8 grid grid-cols-3 gap-3">
        <div className="surface p-4"><p className="text-xs text-muted-foreground">יתרות חיוביות</p><p className="mt-1 text-lg md:text-xl"><Money minor={positive} display cents="never" /></p></div>
        <div className="surface p-4"><p className="text-xs text-muted-foreground">מתוכן נזיל</p><p className="mt-1 text-lg md:text-xl"><Money minor={liquid} display cents="never" /></p></div>
        <div className="surface p-4"><p className="text-xs text-muted-foreground">יתרות שליליות</p><p className="mt-1 text-lg md:text-xl"><Money minor={negative} display cents="never" className={negative ? "text-loss" : ""} /></p></div>
      </div>
      <Suspense><AccountsManager accounts={views} today={today} /></Suspense>
    </div>
  );
}
