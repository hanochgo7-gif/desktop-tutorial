import { cn } from "@/lib/utils";
import { formatMoney, type FormatOpts } from "@/lib/finance/money";

type Tone = "auto" | "gain" | "loss" | "muted" | "none";

/** A money figure. `auto` colours by sign: green when positive, coral when negative. */
export function Money({ minor, currency = "ILS", tone = "none", display = false, className, ...opts }:
  { minor: number; currency?: string; tone?: Tone; display?: boolean; className?: string } & FormatOpts) {
  const t = tone === "auto" ? (minor > 0 ? "gain" : minor < 0 ? "loss" : "muted") : tone;
  return (
    <span className={cn(display ? "figure" : "num", t === "gain" && "text-gain", t === "loss" && "text-loss", t === "muted" && "text-muted-foreground", className)}>
      {formatMoney(minor, currency, opts)}
    </span>
  );
}
