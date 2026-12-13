"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { PeriodKey } from "@/lib/finance/dates";

const OPTIONS: { key: PeriodKey; label: string }[] = [
  { key: "month", label: "החודש" }, { key: "3m", label: "3 חודשים" }, { key: "6m", label: "חצי שנה" }, { key: "12m", label: "שנה" },
];

export function PeriodPicker({ value, from, to }: { value: PeriodKey; from: string; to: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(from);
  const [t, setT] = useState(to);
  const go = (params: Record<string, string>) => {
    const next = new URLSearchParams(sp.toString());
    for (const k of ["period", "from", "to"]) next.delete(k);
    for (const [k, v] of Object.entries(params)) next.set(k, v);
    router.push(`${pathname}?${next.toString()}`, { scroll: false });
  };
  return (
    <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted p-1" role="group" aria-label="תקופה">
      {OPTIONS.map((o) => (
        <button key={o.key} onClick={() => go({ period: o.key })} aria-pressed={value === o.key}
          className={cn("rounded-md px-3 py-1.5 text-xs transition-colors", value === o.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
          {o.label}
        </button>
      ))}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button aria-pressed={value === "custom"} className={cn("rounded-md px-3 py-1.5 text-xs transition-colors", value === "custom" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {value === "custom" ? `${from.split("-").reverse().join("/")} – ${to.split("-").reverse().join("/")}` : "מותאם"}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72 space-y-3">
          <p className="text-sm font-medium">טווח מותאם</p>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">מתאריך<Input type="date" value={f} onChange={(e) => setF(e.target.value)} /></label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">עד תאריך<Input type="date" value={t} onChange={(e) => setT(e.target.value)} /></label>
          <Button size="sm" className="w-full" disabled={!f || !t} onClick={() => { setOpen(false); go({ period: "custom", from: f, to: t }); }}>הצגה</Button>
        </PopoverContent>
      </Popover>
    </div>
  );
}
