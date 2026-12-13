// Rule-based insights. Every insight says what was found, from which data, what it means and what to do.
// A rule stays silent when there isn't enough data: no insight is better than an invented one.
import { addMonths, daysInMonth, fmtMonth, monthKey } from "./dates";
import { budgetReport, upcomingRecurringIncome } from "./budget";
import { averageMonthlyIncome, emergencyCushionMonths, monthFlow, monthlyDebtService } from "./engine";
import { goalProgress } from "./goals";
import { formatMoney, formatPercent } from "./money";
import type { Dataset, ISODate } from "./types";

export type InsightSeverity = "critical" | "warning" | "info" | "positive";
export type InsightKind =
  | "category_increase" | "unusual_expense" | "savings_rate_drop" | "budget_exceeded" | "budget_warning"
  | "debt_burden" | "upcoming_payment" | "recurring_detected" | "savings_gap" | "goal_progress" | "low_cushion"
  | "free_balance";

export interface Insight {
  id: string;
  kind: InsightKind;
  severity: InsightSeverity;
  title: string;
  detected: string; // what was found
  basis: string; // which data
  meaning: string; // why it matters
  action: string; // what to do
  href?: string;
  amountMinor?: number;
}

const ILS = (m: number) => formatMoney(m, "ILS", { cents: "never" });
const SEVERITY_ORDER: Record<InsightSeverity, number> = { critical: 0, warning: 1, info: 2, positive: 3 };

export function generateInsights(ds: Dataset, today: ISODate): Insight[] {
  const out: Insight[] = [];
  const ym = monthKey(today);
  const day = Number(today.slice(8, 10));
  const cat = (id: string | null) => ds.categories.find((c) => c.id === id);
  const cur = monthFlow(ds, ym, today);
  const prevMonths = [1, 2, 3].map((i) => addMonths(ym, -i));
  const prevFlows = prevMonths.map((m) => monthFlow(ds, m));
  const monthsWithData = prevFlows.filter((f) => f.transactionCount > 0).length;

  // 1. categories whose spending rose vs the 3-month average (already above it, even though the month isn't over)
  if (monthsWithData >= 2) {
    for (const [catId, spent] of cur.byCategory) {
      const c = cat(catId);
      if (!c || spent <= 0) continue;
      const hist = prevFlows.filter((f) => f.transactionCount > 0).map((f) => f.byCategory.get(catId) ?? 0);
      const avg = hist.reduce((a, b) => a + b, 0) / hist.length;
      if (avg <= 0) continue;
      const change = (spent - avg) / avg;
      if (change >= 0.2 && spent - avg >= 200_00) {
        out.push({
          id: `inc-${catId}`, kind: "category_increase", severity: change >= 0.5 ? "warning" : "info",
          title: `הוצאות ${c.name} גבוהות ב-${formatPercent(change, 0)} מהממוצע`,
          detected: `החודש הוצאת ${ILS(spent)} על ${c.name}, לעומת ממוצע של ${ILS(Math.round(avg))} בחודש.`,
          basis: `${hist.length} החודשים הקודמים שיש בהם נתונים, מול ${day} הימים הראשונים של ${fmtMonth(ym)}.`,
          meaning: "החודש עוד לא נגמר וההוצאה כבר עברה את הממוצע, כך שהפער צפוי לגדול.",
          action: `בדקו את תנועות ${c.name} החודש, ושקלו להגדיר או להדק תקציב לקטגוריה.`,
          href: `/transactions?category=${catId}&from=${ym}-01`, amountMinor: spent,
        });
      }
    }
  }

  // 2. single expenses far above the category's history (needs at least 5 earlier expenses in the category)
  const monthTx = ds.transactions.filter((t) => t.type === "expense" && t.date.startsWith(ym) && t.date <= today);
  for (const t of monthTx) {
    const hist = ds.transactions.filter((x) => x.type === "expense" && x.categoryId === t.categoryId && x.date < `${ym}-01`).map((x) => x.amountBaseMinor);
    if (hist.length < 5) continue;
    const sorted = [...hist].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const mean = hist.reduce((a, b) => a + b, 0) / hist.length;
    const sd = Math.sqrt(hist.reduce((a, b) => a + (b - mean) ** 2, 0) / hist.length);
    if (t.amountBaseMinor >= 500_00 && t.amountBaseMinor > Math.max(median * 3, mean + 3 * sd)) {
      const c = cat(t.categoryId);
      out.push({
        id: `unusual-${t.id}`, kind: "unusual_expense", severity: "info",
        title: `הוצאה חריגה: ${t.description || c?.name || "ללא תיאור"}`,
        detected: `${ILS(t.amountBaseMinor)} ב-${t.date.split("-").reverse().join("/")}, פי ${(t.amountBaseMinor / median).toFixed(1)} מההוצאה הרגילה ב${c?.name ?? "קטגוריה"}.`,
        basis: `${hist.length} הוצאות קודמות בקטגוריה (חציון ${ILS(median)}).`,
        meaning: "הוצאה חד-פעמית גדולה משנה את תמונת החודש ואת שיעור החיסכון.",
        action: "ודאו שהסכום נכון ושאין חיוב כפול. אם זו הוצאה מתוכננת, אין צורך לעשות דבר.",
        href: `/transactions?q=${encodeURIComponent(t.description ?? "")}`, amountMinor: t.amountBaseMinor,
      });
    }
  }

  // 3. savings rate fell: last full month vs the average of the 3 before it (all with income)
  {
    const last = monthFlow(ds, addMonths(ym, -1));
    const before = [2, 3, 4].map((i) => monthFlow(ds, addMonths(ym, -i))).filter((f) => f.savingsRate != null);
    if (last.savingsRate != null && before.length >= 2) {
      const avg = before.reduce((a, f) => a + (f.savingsRate ?? 0), 0) / before.length;
      if (avg - last.savingsRate >= 0.1) {
        out.push({
          id: "savings-drop", kind: "savings_rate_drop", severity: last.savingsRate < 0 ? "critical" : "warning",
          title: `שיעור החיסכון ירד ל-${formatPercent(last.savingsRate, 0)}`,
          detected: `ב${fmtMonth(addMonths(ym, -1))} חסכת ${formatPercent(last.savingsRate, 0)} מההכנסות, לעומת ממוצע של ${formatPercent(avg, 0)} קודם לכן.`,
          basis: `הכנסות והוצאות של ${before.length + 1} חודשים מלאים.`,
          meaning: last.savingsRate < 0 ? "ההוצאות עלו על ההכנסות: החודש מומן מחסכונות או מאשראי." : "פחות כסף מכל שקל שנכנס נשאר לחיסכון.",
          action: "בדקו אילו קטגוריות עלו בחודש הזה במסך התקציב.",
          href: "/budget",
        });
      }
    }
  }

  // 4. budgets: crossed, and close to the limit
  const br = budgetReport(ds, ym, today);
  for (const l of br.lines) {
    if (l.level === "over") {
      out.push({
        id: `over-${l.category.id}`, kind: "budget_exceeded", severity: "critical",
        title: `חריגה מתקציב ${l.category.name}`,
        detected: `הוצאת ${ILS(l.spentMinor)} מתוך ${ILS(l.budgetMinor)}: חריגה של ${ILS(-l.remainingMinor)}.`,
        basis: `תקציב ${br.budgets.inherited ? `שהועתק מ${fmtMonth(br.budgets.sourceMonth!)}` : `של ${fmtMonth(ym)}`} ותנועות החודש.`,
        meaning: "כל הוצאה נוספת בקטגוריה תבוא על חשבון קטגוריה אחרת או החיסכון.",
        action: "עצרו הוצאות לא הכרחיות בקטגוריה, או העבירו תקציב מקטגוריה אחרת.",
        href: "/budget", amountMinor: -l.remainingMinor,
      });
    } else if (l.level === "warn90") {
      out.push({
        id: `warn-${l.category.id}`, kind: "budget_warning", severity: "warning",
        title: `נוצלו ${formatPercent(l.utilization, 0)} מתקציב ${l.category.name}`,
        detected: `נשארו ${ILS(l.remainingMinor)} עד סוף החודש.`,
        basis: `תקציב ${ILS(l.budgetMinor)} ותנועות החודש.`,
        meaning: `עוד ${daysInMonth(ym) - day} ימים לסוף החודש והתקציב כמעט נגמר.`,
        action: "האטו את ההוצאות בקטגוריה עד תחילת החודש הבא.",
        href: "/budget",
      });
    }
  }

  // 5. liabilities weighing on cash flow, and payments due in the next 7 days
  const avgIncome = averageMonthlyIncome(ds, ym, 3);
  const debt = monthlyDebtService(ds, today);
  if (avgIncome && debt > 0) {
    const share = debt / avgIncome;
    if (share >= 0.3) {
      out.push({
        id: "debt-burden", kind: "debt_burden", severity: share >= 0.4 ? "critical" : "warning",
        title: `החזרי ההלוואות הם ${formatPercent(share, 0)} מההכנסה`,
        detected: `תשלומים חודשיים של ${ILS(debt)} מול הכנסה ממוצעת של ${ILS(avgIncome)}.`,
        basis: "התשלום החודשי של כל ההתחייבויות הפעילות והכנסות 3 החודשים האחרונים.",
        meaning: "מעל 30% מההכנסה להחזרים מצמצם את הגמישות ואת היכולת לחסוך.",
        action: "שקלו מחזור או פירעון מוקדם של ההלוואה בריבית הגבוהה ביותר.",
        href: "/liabilities", amountMinor: debt,
      });
    }
  }
  for (const l of ds.liabilities) {
    if (l.archived || !l.nextPaymentDate || l.currentBalanceMinor <= 0) continue;
    const days = Math.round((Date.parse(l.nextPaymentDate) - Date.parse(today)) / 86_400_000);
    if (days >= 0 && days <= 7) {
      out.push({
        id: `due-${l.id}`, kind: "upcoming_payment", severity: "info",
        title: `תשלום ${l.name} ${days === 0 ? "היום" : days === 1 ? "מחר" : `בעוד ${days} ימים`}`,
        detected: l.monthlyPaymentMinor ? `תשלום של ${formatMoney(l.monthlyPaymentMinor, l.currency, { cents: "never" })}.` : "מועד תשלום קרוב.",
        basis: "מועד התשלום הקרוב שהוגדר בהתחייבות.",
        meaning: "כדאי לוודא שיש יתרה מספקת בחשבון החיוב.",
        action: "אחרי התשלום, רשמו אותו כדי לעדכן את היתרה.",
        href: "/liabilities",
      });
    }
  }

  // 6. recurring-looking expenses not yet defined as recurring (same description, similar amount, 3 of the last 4 months)
  {
    const groups = new Map<string, { months: Set<string>; amounts: number[]; categoryId: string | null }>();
    const from = `${addMonths(ym, -4)}-01`;
    for (const t of ds.transactions) {
      if (t.type !== "expense" || t.recurringId || !t.description || t.date < from) continue;
      const key = t.description.trim().toLowerCase();
      const g = groups.get(key) ?? { months: new Set(), amounts: [], categoryId: t.categoryId };
      g.months.add(t.date.slice(0, 7)); g.amounts.push(t.amountBaseMinor);
      groups.set(key, g);
    }
    for (const [key, g] of groups) {
      if (g.months.size < 3) continue;
      const min = Math.min(...g.amounts), max = Math.max(...g.amounts);
      if (min <= 0 || (max - min) / min > 0.15) continue;
      const avg = Math.round(g.amounts.reduce((a, b) => a + b, 0) / g.amounts.length);
      out.push({
        id: `rec-${key}`, kind: "recurring_detected", severity: "info",
        title: `נראה כמו הוצאה קבועה: ${key}`,
        detected: `כ-${ILS(avg)} בכל אחד מ-${g.months.size} החודשים האחרונים.`,
        basis: `${g.amounts.length} תנועות עם אותו תיאור וסכום דומה.`,
        meaning: "הוצאה קבועה שלא מוגדרת ככזו לא נכללת בתחזית סוף החודש.",
        action: "הגדירו אותה כהוצאה חוזרת כדי שתירשם אוטומטית ותיכנס לתחזית, או בדקו אם המנוי עוד נחוץ.",
        href: "/transactions?tab=recurring", amountMinor: avg,
      });
    }
  }

  // 7. savings target vs actual (profile monthly target, or the sum of active goals' planned deposits)
  {
    const planned = ds.profile?.monthlySavingsTargetMinor
      ?? (ds.goals.filter((g) => g.status === "active").reduce((s, g) => s + (g.monthlyContributionMinor ?? 0), 0) || null);
    const full = prevFlows.filter((f) => f.incomeMinor > 0);
    if (planned && full.length >= 2) {
      const actual = Math.round(full.reduce((s, f) => s + f.netMinor, 0) / full.length);
      if (actual < planned) {
        const gap = planned - actual;
        out.push({
          id: "savings-gap", kind: "savings_gap", severity: gap > planned / 2 ? "warning" : "info",
          title: `חוסכים ${ILS(gap)} פחות מהיעד בחודש`,
          detected: `חיסכון נטו ממוצע של ${ILS(actual)} בחודש, מול יעד של ${ILS(planned)}.`,
          basis: `${full.length} חודשים מלאים אחרונים${ds.profile?.monthlySavingsTargetMinor ? " ויעד החיסכון החודשי בהגדרות" : " וההפקדות המתוכננות ביעדים"}.`,
          meaning: "בקצב הנוכחי היעדים יושגו מאוחר מהמתוכנן.",
          action: "הגדירו הוראת קבע לחיסכון בתחילת החודש, או עדכנו את היעד כך שיהיה ריאלי.",
          href: "/goals", amountMinor: gap,
        });
      } else {
        out.push({
          id: "savings-ok", kind: "savings_gap", severity: "positive",
          title: "החיסכון עומד ביעד",
          detected: `חיסכון נטו ממוצע של ${ILS(actual)} בחודש, מעל היעד של ${ILS(planned)}.`,
          basis: `${full.length} חודשים מלאים אחרונים.`,
          meaning: "אתם בקצב הנכון.", action: "שקלו להעלות את היעד או להפנות את העודף להשקעה.", href: "/goals",
        });
      }
    }
  }

  // goal milestones
  for (const g of ds.goals.filter((x) => x.status === "active")) {
    const p = goalProgress(ds, g, today);
    if (p.percent >= 1) {
      out.push({ id: `goal-done-${g.id}`, kind: "goal_progress", severity: "positive", title: `היעד "${g.name}" הושג`,
        detected: `${ILS(p.currentMinor)} מתוך ${ILS(p.targetMinor)}.`, basis: "התקדמות היעד.", meaning: "הגעתם לסכום היעד.",
        action: "סמנו את היעד כהושג והגדירו את היעד הבא.", href: "/goals" });
    } else if (p.onTrack === false && p.requiredPerMonthMinor) {
      out.push({ id: `goal-behind-${g.id}`, kind: "goal_progress", severity: "warning", title: `היעד "${g.name}" בפיגור`,
        detected: `כדי להגיע ליעד בזמן צריך ${ILS(p.requiredPerMonthMinor)} בחודש${p.paceMinorPerMonth != null ? `, והקצב ${p.paceSource === "measured" ? "בפועל" : "המתוכנן"} הוא ${ILS(p.paceMinorPerMonth)}` : ""}.`,
        basis: p.paceSource === "measured" ? "שינוי בפועל ב-3 החודשים האחרונים." : "ההפקדה החודשית המתוכננת.",
        meaning: "בקצב הנוכחי היעד לא יושג עד תאריך היעד.", action: "הגדילו את ההפקדה החודשית או דחו את תאריך היעד.", href: "/goals" });
    }
  }

  // emergency cushion
  {
    const c = emergencyCushionMonths(ds, today);
    if (c.months != null && c.months < 3) {
      out.push({ id: "cushion", kind: "low_cushion", severity: c.months < 1 ? "critical" : "warning",
        title: `כרית הביטחון מספיקה ל-${c.months.toFixed(1)} חודשים`,
        detected: `נכסים נזילים של ${ILS(c.liquidMinor)} מול הוצאה חודשית ממוצעת של ${ILS(c.avgExpenseMinor ?? 0)}.`,
        basis: "יתרות חשבונות עו״ש, מזומן וחיסכון, והוצאות 3 החודשים האחרונים.",
        meaning: "מקובל להחזיק כרית של 3 עד 6 חודשי הוצאות למקרה של אובדן הכנסה.",
        action: "צרו יעד מסוג קרן חירום והפקידו אליה סכום קבוע בכל חודש.", href: "/goals" });
    }
  }

  // estimated free balance to month end
  if (br.forecast?.projectedMinor != null && cur.transactionCount > 0) {
    const free = cur.incomeMinor + upcomingRecurringIncome(ds, today) - br.forecast.projectedMinor;
    out.push({
      id: "free-balance", kind: "free_balance", severity: free < 0 ? "warning" : "info",
      title: free < 0 ? `צפוי גירעון של ${ILS(-free)} עד סוף החודש (אומדן)` : `צפויים להישאר ${ILS(free)} עד סוף החודש (אומדן)`,
      detected: `הכנסות עד היום ${ILS(cur.incomeMinor)} והכנסות קבועות צפויות, מול הוצאות צפויות של ${ILS(br.forecast.projectedMinor)}.`,
      basis: `קצב ההוצאות המשתנות ב-${br.forecast.daysElapsed} הימים הראשונים בחודש, ועוד הוצאות קבועות שעוד לא חויבו.`,
      meaning: "זה אומדן על בסיס הקצב הנוכחי, לא תחזית מדויקת.",
      action: free < 0 ? "צמצמו הוצאות משתנות עד סוף החודש." : "שקלו להעביר חלק מהיתרה לחיסכון כבר עכשיו.",
      href: "/budget", amountMinor: free,
    });
  }

  return out.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}
