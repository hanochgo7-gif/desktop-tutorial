import { loadDataset } from "@/lib/data/load";
import { goalProgress } from "@/lib/finance/goals";
import { PageHeader } from "@/components/app/page-header";
import { GoalsManager } from "@/components/app/goals-manager";

export const metadata = { title: "יעדים פיננסיים" };

const ORDER = { active: 0, paused: 1, achieved: 2, cancelled: 3 } as const;

export default async function GoalsPage() {
  const { ds, today } = await loadDataset();
  const progress = [...ds.goals].sort((a, b) => ORDER[a.status] - ORDER[b.status]).map((g) => goalProgress(ds, g, today));
  return (
    <div>
      <PageHeader title="יעדים פיננסיים" description="קצב ההתקדמות נמדד מהנתונים בפועל כשהיעד מקושר. בלי היסטוריה, מוצג הקצב המתוכנן ומסומן ככזה." />
      <GoalsManager progress={progress} accounts={ds.accounts.filter((a) => !a.archived).map((a) => ({ id: a.id, name: a.name }))} liabilities={ds.liabilities.map((l) => ({ id: l.id, name: l.name }))} />
    </div>
  );
}
