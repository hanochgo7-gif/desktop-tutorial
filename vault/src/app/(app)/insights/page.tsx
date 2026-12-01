import { Lightbulb } from "lucide-react";
import { loadDataset } from "@/lib/data/load";
import { generateInsights, type InsightSeverity } from "@/lib/finance/insights";
import { PageHeader, EmptyState } from "@/components/app/page-header";
import { InsightCard } from "@/components/app/insight-card";

export const metadata = { title: "תובנות" };

const GROUPS: { key: InsightSeverity; title: string }[] = [
  { key: "critical", title: "דורש טיפול" }, { key: "warning", title: "לתשומת לב" }, { key: "info", title: "מידע" }, { key: "positive", title: "מה עובד טוב" },
];

export default async function InsightsPage() {
  const { ds, today } = await loadDataset();
  const insights = generateInsights(ds, today);
  return (
    <div>
      <PageHeader title="תובנות" description="מנוע כללים שקוף: כל תובנה מציגה מה זוהה, על בסיס אילו נתונים, מה המשמעות ומה אפשר לעשות. בלי בינה מלאכותית חיצונית ובלי ניחושים." />
      {insights.length === 0 ? (
        <EmptyState icon={<Lightbulb />} title="אין עדיין תובנות">
          תובנות דורשות בסיס: לפחות חודשיים של הכנסות והוצאות להשוואה, תקציב לחודש, התחייבויות או יעדים. כשיהיו מספיק נתונים, הן יופיעו כאן.
        </EmptyState>
      ) : (
        <div className="space-y-8">
          {GROUPS.map((g) => {
            const list = insights.filter((i) => i.severity === g.key);
            if (!list.length) return null;
            return (
              <section key={g.key} aria-label={g.title}>
                <h2 className="mb-3 text-sm text-muted-foreground">{g.title} ({list.length})</h2>
                <div className="flex flex-col gap-3">{list.map((i) => <InsightCard key={i.id} insight={i} detailed />)}</div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
