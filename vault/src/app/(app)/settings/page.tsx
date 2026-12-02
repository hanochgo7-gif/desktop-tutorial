import Link from "next/link";
import { Download, FileText, ShieldCheck } from "lucide-react";
import { loadDataset } from "@/lib/data/load";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Section } from "@/components/app/page-header";
import { CategoriesPanel, PasswordForm, ProfileForm, RatesPanel } from "@/components/app/settings-panels";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { SmsPanel, type TokenRow } from "@/components/app/sms-panel";
import { headers } from "next/headers";
import { Button } from "@/components/ui/button";

export const metadata = { title: "הגדרות" };

const TABLE_LABEL: Record<string, string> = {
  transactions: "תנועה", accounts: "חשבון", assets: "נכס", asset_snapshots: "עדכון שווי", liabilities: "התחייבות", liability_payments: "תשלום",
  goals: "יעד", budgets: "תקציב", ingest_tokens: "קוד SMS", recurring_transactions: "תנועה קבועה", exchange_rates: "שער המרה", categories: "קטגוריה",
};

export default async function SettingsPage() {
  const { ds, today, user } = await loadDataset();
  const sb = await createClient();
  const { data: tokenRows } = await sb.from("ingest_tokens").select("id, label, account_id, created_at, last_used_at").is("revoked_at", null).order("created_at", { ascending: false });
  const tokens: TokenRow[] = (tokenRows ?? []).map((t) => ({ id: t.id, label: t.label, accountName: ds.accounts.find((a) => a.id === t.account_id)?.name ?? "", createdAt: t.created_at, lastUsedAt: t.last_used_at }));
  const smsAccounts = ds.accounts.filter((a) => !a.archived && a.currency === "ILS")
    .sort((a, b) => Number(b.type === "credit_card") - Number(a.type === "credit_card")).map((a) => ({ id: a.id, name: a.name }));
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const endpoint = `${process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || `${h.get("x-forwarded-proto") ?? "https"}://${host}`}/api/ingest/sms`;
  const { data: log } = await sb.from("audit_log").select("id, table_name, action, created_at, old_data, new_data").order("created_at", { ascending: false }).limit(30);
  const usage: Record<string, number> = {};
  for (const t of ds.transactions) {
    if (t.categoryId) usage[t.categoryId] = (usage[t.categoryId] ?? 0) + 1;
    if (t.subcategoryId) usage[t.subcategoryId] = (usage[t.subcategoryId] ?? 0) + 1;
  }
  const fmt = new Intl.DateTimeFormat("he-IL", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Jerusalem" });
  const name = (r: Record<string, unknown> | null) => (r?.name ?? r?.description ?? "") as string;

  return (
    <div className="space-y-5">
      <PageHeader title="הגדרות" description={<span dir="ltr">{user.email}</span>} />
      <Section title="פרופיל"><ProfileForm displayName={ds.profile?.displayName ?? null} target={ds.profile?.monthlySavingsTargetMinor ?? null} /></Section>
      <Section title="מראה" actions={<ThemeToggle withLabel />}><p className="text-sm text-muted-foreground">מצב כהה הוא ברירת המחדל. הבחירה נשמרת בדפדפן.</p></Section>
      <Section title="קטגוריות"><CategoriesPanel categories={ds.categories} usage={usage} /></Section>
      <section id="sms" className="scroll-mt-20"><Section title="רישום אוטומטי מ-SMS של כרטיס האשראי" description="אוטומציה חד-פעמית באייפון, ומאז כל עסקה בכרטיס נרשמת לבד."><SmsPanel endpoint={endpoint} accounts={smsAccounts} tokens={tokens} today={today} /></Section></section>
      <section id="rates" className="scroll-mt-20"><Section title="שערי המרה" description="מטבע הבסיס הוא שקל. השערים מוזנים ידנית ונשמרים עם תאריך."><RatesPanel rates={ds.rates} today={today} /></Section></section>
      <Section title="ייצוא וגיבוי" description="הנתונים שלכם, בכל רגע. הקבצים נוצרים בשרת מהנתונים שלכם בלבד.">
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><a href="/api/export/transactions"><Download className="size-4" />כל התנועות (CSV)</a></Button>
          <Button asChild variant="outline"><a href="/api/export/backup"><Download className="size-4" />גיבוי מלא (JSON)</a></Button>
          <Button asChild variant="outline"><Link href="/report"><FileText className="size-4" />דוח פיננסי מסכם</Link></Button>
        </div>
      </Section>
      <Section title="יומן שינויים" description="עריכות ומחיקות נרשמות אוטומטית במסד הנתונים, כולל הערכים הקודמים.">
        {log?.length ? (
          <ul className="divide-y divide-border/70 text-sm">
            {log.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2">
                <span className="num w-28 text-xs text-muted-foreground">{fmt.format(new Date(e.created_at))}</span>
                <span className={e.action === "DELETE" ? "text-loss" : ""}>{e.action === "DELETE" ? "נמחק" : "עודכן"}</span>
                <span className="text-muted-foreground">{TABLE_LABEL[e.table_name] ?? e.table_name}</span>
                <span className="truncate">{name((e.new_data ?? e.old_data) as Record<string, unknown> | null)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">אין עדיין שינויים מתועדים.</p>}
      </Section>
      <Section title="אבטחה">
        <PasswordForm />
        <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-gain" />כל שורה במסד הנתונים מוגנת ב-Row Level Security: רק אתם יכולים לקרוא או לשנות אותה. האפליקציה לא משתמשת במפתח שרת סודי.</p>
      </Section>
    </div>
  );
}
