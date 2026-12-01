"use client";
// Minimal charts. Time runs right-to-left (RTL reading order), the value axis sits on the right.
// Values arrive in minor units and are formatted with the same money formatter as the rest of the app.
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useMounted } from "@/lib/use-mounted";
import { formatMoney, formatPercent } from "@/lib/finance/money";

/** Charts measure the DOM, so they render after mount; the frame keeps the layout from jumping. */
function Frame({ height, children }: { height: number; children: React.ReactNode }) {
  const mounted = useMounted();
  return <div style={{ height }} className="w-full">{mounted ? children : null}</div>;
}

const axisTick = { fill: "var(--muted-foreground)", fontSize: 11 };
const compact = (v: number) => formatMoney(Math.round(v), "ILS", { compact: true });

function TipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="min-w-40 rounded-lg border bg-popover px-3 py-2 text-xs shadow-lg" dir="rtl">
      <p className="mb-1.5 font-medium">{title}</p>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted-foreground">{r.color && <i className="inline-block size-2 rounded-full" style={{ background: r.color }} />}{r.label}</span>
          <span className="num">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

type TipProps<T> = { active?: boolean; payload?: ReadonlyArray<{ payload?: unknown }> } & { __t?: T };

export interface NetWorthPoint { label: string; value: number; assets: number; liabilities: number }
export function NetWorthChart({ data, height = 220 }: { data: NetWorthPoint[]; height?: number }) {
  return (
    <Frame height={height}><ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="nwFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.32} />
            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 4" />
        <XAxis dataKey="label" reversed tick={axisTick} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={12} />
        <YAxis orientation="right" tick={axisTick} tickLine={false} axisLine={false} width={64} tickFormatter={compact} domain={["auto", "auto"]} />
        <Tooltip cursor={{ stroke: "var(--border)" }} content={({ active, payload }: TipProps<NetWorthPoint>) => { const p = payload?.[0]?.payload as NetWorthPoint | undefined; return active && p ? (
          <TipBox title={p.label} rows={[
            { label: "שווי נקי", value: formatMoney(p.value, "ILS", { cents: "never" }), color: "var(--chart-1)" },
            { label: "נכסים", value: formatMoney(p.assets, "ILS", { cents: "never" }) },
            { label: "התחייבויות", value: formatMoney(p.liabilities, "ILS", { cents: "never" }) },
          ]} />) : null; }} />
        <Area type="monotone" dataKey="value" stroke="var(--chart-1)" strokeWidth={2} fill="url(#nwFill)" dot={false} activeDot={{ r: 4 }} isAnimationActive />
      </AreaChart>
    </ResponsiveContainer></Frame>
  );
}

export interface FlowPoint { label: string; income: number; expense: number }
export function IncomeExpenseChart({ data, height = 220 }: { data: FlowPoint[]; height?: number }) {
  return (
    <Frame height={height}><ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }} barGap={3} barCategoryGap="28%">
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 4" />
        <XAxis dataKey="label" reversed tick={axisTick} tickLine={false} axisLine={false} />
        <YAxis orientation="right" tick={axisTick} tickLine={false} axisLine={false} width={64} tickFormatter={compact} />
        <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={({ active, payload }: TipProps<FlowPoint>) => { const p = payload?.[0]?.payload as FlowPoint | undefined; return active && p ? (
          <TipBox title={p.label} rows={[
            { label: "הכנסות", value: formatMoney(p.income, "ILS", { cents: "never" }), color: "var(--chart-1)" },
            { label: "הוצאות", value: formatMoney(p.expense, "ILS", { cents: "never" }), color: "var(--chart-2)" },
            { label: "נטו", value: formatMoney(p.income - p.expense, "ILS", { cents: "never", sign: true }) },
          ]} />) : null; }} />
        <Bar dataKey="income" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={28} />
        <Bar dataKey="expense" fill="var(--chart-2)" radius={[4, 4, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ResponsiveContainer></Frame>
  );
}

export interface Slice { id: string; name: string; value: number; color: string }
export function CategoryDonut({ data, total, height = 200 }: { data: Slice[]; total: number; height?: number }) {
  const top = data.slice(0, 6);
  const rest = data.slice(6).reduce((s, d) => s + d.value, 0);
  const slices = rest > 0 ? [...top, { id: "rest", name: "אחר", value: rest, color: "var(--chart-2)" }] : top;
  return (
    <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,180px)_1fr]">
      <div className="relative mx-auto w-full max-w-[180px]">
        <Frame height={height}><ResponsiveContainer width="100%" height={height}>
          <PieChart>
            <Pie data={slices} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="100%" paddingAngle={1.5} stroke="none" startAngle={90} endAngle={-270} isAnimationActive>
              {slices.map((s) => <Cell key={s.id} fill={s.color} />)}
            </Pie>
            <Tooltip content={({ active, payload }: TipProps<Slice>) => { const p = payload?.[0]?.payload as Slice | undefined; return active && p ? (
              <TipBox title={p.name} rows={[
                { label: "סכום", value: formatMoney(p.value, "ILS", { cents: "never" }) },
                { label: "חלק", value: formatPercent(total ? p.value / total : null, 0) },
              ]} />) : null; }} />
          </PieChart>
        </ResponsiveContainer></Frame>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[11px] text-muted-foreground">סה״כ</span>
          <span className="figure text-base">{formatMoney(total, "ILS", { compact: true })}</span>
        </div>
      </div>
      <ul className="flex flex-col gap-2 text-sm">
        {slices.map((s) => (
          <li key={s.id} className="flex items-center gap-2">
            <i className="size-2.5 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{s.name}</span>
            <span className="num text-muted-foreground">{formatPercent(total ? s.value / total : null, 0)}</span>
            <span className="num w-24 text-left">{formatMoney(s.value, "ILS", { cents: "never" })}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface SavingsPoint { label: string; net: number; cumulative: number; rate: number | null }
export function SavingsChart({ data, height = 220 }: { data: SavingsPoint[]; height?: number }) {
  return (
    <Frame height={height}><ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 4" />
        <XAxis dataKey="label" reversed tick={axisTick} tickLine={false} axisLine={false} />
        <YAxis orientation="right" tick={axisTick} tickLine={false} axisLine={false} width={64} tickFormatter={compact} />
        <ReferenceLine y={0} stroke="var(--border)" />
        <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={({ active, payload }: TipProps<SavingsPoint>) => { const p = payload?.[0]?.payload as SavingsPoint | undefined; return active && p ? (
          <TipBox title={p.label} rows={[
            { label: "חיסכון נטו", value: formatMoney(p.net, "ILS", { cents: "never", sign: true }) },
            { label: "שיעור חיסכון", value: formatPercent(p.rate, 0) },
            { label: "מצטבר בתקופה", value: formatMoney(p.cumulative, "ILS", { cents: "never", sign: true }), color: "var(--chart-4)" },
          ]} />) : null; }} />
        <Bar dataKey="net" radius={[4, 4, 0, 0]} maxBarSize={28}>
          {data.map((d, i) => <Cell key={i} fill={d.net >= 0 ? "var(--chart-1)" : "var(--loss)"} />)}
        </Bar>
        <Line type="monotone" dataKey="cumulative" stroke="var(--chart-4)" strokeWidth={1.75} dot={false} />
      </ComposedChart>
    </ResponsiveContainer></Frame>
  );
}

export interface ValuePoint { label: string; value: number }
export function ValueChart({ data, height = 200, color = "var(--chart-1)" }: { data: ValuePoint[]; height?: number; color?: string }) {
  return (
    <Frame height={height}><ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="valFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.28} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 4" />
        <XAxis dataKey="label" reversed tick={axisTick} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={12} />
        <YAxis orientation="right" tick={axisTick} tickLine={false} axisLine={false} width={64} tickFormatter={compact} />
        <Tooltip content={({ active, payload }: TipProps<ValuePoint>) => { const p = payload?.[0]?.payload as ValuePoint | undefined; return active && p ? (
          <TipBox title={p.label} rows={[{ label: "שווי", value: formatMoney(p.value, "ILS", { cents: "never" }) }]} />) : null; }} />
        <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2} fill="url(#valFill)" dot={false} />
      </AreaChart>
    </ResponsiveContainer></Frame>
  );
}
