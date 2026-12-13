import Link from "next/link";
import { AlertOctagon, AlertTriangle, CheckCircle2, Info, ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Insight } from "@/lib/finance/insights";

const STYLE = {
  critical: { icon: AlertOctagon, cls: "text-loss", ring: "before:bg-loss", label: "דורש טיפול" },
  warning: { icon: AlertTriangle, cls: "text-warn", ring: "before:bg-warn", label: "לתשומת לב" },
  info: { icon: Info, cls: "text-info", ring: "before:bg-info", label: "מידע" },
  positive: { icon: CheckCircle2, cls: "text-gain", ring: "before:bg-gain", label: "חיובי" },
} as const;

export function InsightCard({ insight, detailed = false }: { insight: Insight; detailed?: boolean }) {
  const s = STYLE[insight.severity];
  const Icon = s.icon;
  return (
    <article className={cn("relative overflow-hidden rounded-xl border bg-card p-4 ps-5 before:absolute before:inset-y-3 before:right-0 before:w-[3px] before:rounded-full", s.ring)}>
      <div className="flex items-start gap-3">
        <Icon className={cn("mt-0.5 size-4 shrink-0", s.cls)} aria-label={s.label} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <h3 className="text-sm leading-snug font-medium">{insight.title}</h3>
          <p className="text-sm text-muted-foreground">{insight.detected}</p>
          {detailed && (
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
              <div className="rounded-lg bg-muted/60 p-2.5"><dt className="mb-0.5 text-xs text-muted-foreground">על בסיס</dt><dd>{insight.basis}</dd></div>
              <div className="rounded-lg bg-muted/60 p-2.5"><dt className="mb-0.5 text-xs text-muted-foreground">המשמעות</dt><dd>{insight.meaning}</dd></div>
              <div className="rounded-lg bg-muted/60 p-2.5"><dt className="mb-0.5 text-xs text-muted-foreground">פעולה אפשרית</dt><dd>{insight.action}</dd></div>
            </dl>
          )}
          {!detailed && <p className="text-xs text-muted-foreground"><span className="text-foreground/80">מה אפשר לעשות: </span>{insight.action}</p>}
          {insight.href && (
            <Link href={insight.href} className="inline-flex items-center gap-1 pt-1 text-xs text-gain hover:underline">לפרטים<ArrowLeft className="size-3" /></Link>
          )}
        </div>
      </div>
    </article>
  );
}
