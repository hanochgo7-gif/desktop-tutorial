import { AppShell } from "@/components/app/shell";
import { loadDataset } from "@/lib/data/load";
import { addDays } from "@/lib/finance/dates";
import type { TxFormData } from "@/components/app/transaction-form";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { user, ds, today } = await loadDataset();
  // frequent categories in the last 90 days, for one-tap selection in the transaction form
  const since = addDays(today, -90);
  const counts = new Map<string, number>();
  for (const t of ds.transactions) {
    if (t.date < since || !t.categoryId || (t.type !== "income" && t.type !== "expense")) continue;
    const k = t.subcategoryId ?? t.categoryId;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const top = (kind: "income" | "expense") => [...counts.entries()]
    .filter(([id]) => ds.categories.find((c) => c.id === id)?.kind === kind).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const txData: TxFormData = {
    accounts: ds.accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency, type: a.type, archived: a.archived })),
    categories: ds.categories,
    frequent: { income: top("income"), expense: top("expense") },
    today,
  };
  return <AppShell email={user.email} txData={txData}>{children}</AppShell>;
}
