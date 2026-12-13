import { addMonths } from "./dates";
import { monthFlow } from "./engine";
import type { Dataset } from "./types";

/** Average monthly spend per top-level expense category over the n months before `ym` that have any data. */
export function averageByCategory(ds: Pick<Dataset, "transactions" | "payments">, ym: string, n = 3): Map<string, number> {
  const sums = new Map<string, number>();
  let months = 0;
  for (let i = 1; i <= n; i++) {
    const f = monthFlow(ds, addMonths(ym, -i));
    if (f.transactionCount === 0) continue;
    months++;
    for (const [k, v] of f.byCategory) sums.set(k, (sums.get(k) ?? 0) + v);
  }
  const out = new Map<string, number>();
  if (!months) return out;
  for (const [k, v] of sums) if (v > 0) out.set(k, Math.round(v / months));
  return out;
}
