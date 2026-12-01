import { loadDataset } from "@/lib/data/load";
import { accountBalance, assetCostBasis, assetReturn, assetValueAt, dataStart, LIQUID_ACCOUNT_TYPES, netWorthAt, toBase } from "@/lib/finance/engine";
import { addMonths, fmtMonthShort, monthEnd, monthKey, monthRange } from "@/lib/finance/dates";
import { formatMoney, formatPercent } from "@/lib/finance/money";
import { PageHeader, Section } from "@/components/app/page-header";
import { Money } from "@/components/app/money";
import { ValueChart } from "@/components/app/charts";
import { AssetsManager, ASSET_LABEL, type AssetView } from "@/components/app/assets-manager";
import { ACCOUNT_TYPE_LABEL } from "@/components/app/accounts-manager";

export const metadata = { title: "נכסים והשקעות" };

export default async function AssetsPage() {
  const { ds, today } = await loadDataset();
  const nw = netWorthAt(ds, today);
  const views: AssetView[] = ds.assets.map((a) => {
    const r = assetReturn(ds, a);
    const v = toBase(ds, a.currentValueMinor, a.currency, today);
    return { ...a, costBasisMinor: assetCostBasis(ds, a), gainMinor: r?.gainMinor ?? null, gainPct: r?.pct ?? null, baseMinor: v.missingRate ? null : v.baseMinor,
      txCount: ds.transactions.filter((t) => t.assetId === a.id).length, snapshots: ds.snapshots.filter((s) => s.assetId === a.id) };
  });

  // value of standalone assets at each month end over the last 12 months (only from the first data on)
  const start = dataStart(ds);
  const cur = monthKey(today);
  const months = monthRange(addMonths(cur, -11), cur).filter((m) => !start || m >= start.slice(0, 7));
  const series = months.map((m) => {
    const d = m === cur ? today : monthEnd(m);
    return { label: fmtMonthShort(m), value: ds.assets.reduce((s, a) => s + toBase(ds, assetValueAt(ds, a, d), a.currency, d).baseMinor, 0) };
  });

  const byCat = new Map<string, number>();
  for (const a of views) if (!a.archived && a.baseMinor) byCat.set(a.category, (byCat.get(a.category) ?? 0) + a.baseMinor);
  const accountsAsAssets = ds.accounts.filter((a) => !a.archived).map((a) => ({ a, bal: accountBalance(ds, a) })).filter((x) => x.bal > 0);

  return (
    <div className="space-y-5">
      <PageHeader title="נכסים והשקעות" description="השווי הנוכחי נפרד ממחיר הרכישה. תשואה מוצגת רק כשיש מחיר רכישה ועדכון שווי." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="surface p-4"><p className="text-xs text-muted-foreground">סך הנכסים</p><p className="mt-1 text-xl"><Money minor={nw.assetsMinor} display cents="never" /></p></div>
        <div className="surface p-4"><p className="text-xs text-muted-foreground">השקעות ונכסים</p><p className="mt-1 text-xl"><Money minor={nw.investmentsMinor} display cents="never" /></p></div>
        <div className="surface p-4"><p className="text-xs text-muted-foreground">חשבונות</p><p className="mt-1 text-xl"><Money minor={nw.accountsMinor} display cents="never" /></p></div>
        <div className="surface p-4"><p className="text-xs text-muted-foreground">נזיל</p><p className="mt-1 text-xl"><Money minor={nw.liquidMinor} display cents="never" /></p></div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Section title="התפתחות שווי ההשקעות והנכסים" description="סוף כל חודש, לפי עדכוני השווי ששמרתם">
          {ds.snapshots.length && series.length >= 2 ? <ValueChart data={series} /> : <div className="flex h-[200px] items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">הגרף יופיע אחרי עדכוני שווי בשני חודשים לפחות.</div>}
        </Section>
        <Section title="פיזור">
          {byCat.size ? (
            <ul className="space-y-3 text-sm">
              {[...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                <li key={k}>
                  <div className="mb-1 flex justify-between"><span>{ASSET_LABEL[k as keyof typeof ASSET_LABEL]}</span><span className="num text-muted-foreground">{formatMoney(v, "ILS", { cents: "never" })} · {formatPercent(v / nw.investmentsMinor, 0)}</span></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-gain/80" style={{ width: `${(v / nw.investmentsMinor) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">אין נכסים עם שווי.</p>}
        </Section>
      </div>

      <Section><AssetsManager assets={views} accounts={ds.accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency, archived: a.archived }))} today={today} /></Section>

      <Section title="נכסים בחשבונות" description="יתרות חיוביות בחשבונות נספרות כנכסים פעם אחת בלבד. ניהול שלהן במסך החשבונות.">
        {accountsAsAssets.length ? (
          <ul className="divide-y divide-border/70 text-sm">
            {accountsAsAssets.map(({ a, bal }) => (
              <li key={a.id} className="flex items-center justify-between py-2.5">
                <span>{a.name} <span className="text-xs text-muted-foreground">· {ACCOUNT_TYPE_LABEL[a.type]}{LIQUID_ACCOUNT_TYPES.includes(a.type) ? " · נזיל" : ""}</span></span>
                <span className="num">{formatMoney(bal, a.currency, { cents: "never" })}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">אין חשבונות ביתרה חיובית.</p>}
      </Section>
    </div>
  );
}
