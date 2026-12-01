import type { Category, Transaction } from "./types";
import { isValidISO } from "./dates";

export interface TxFilter { q?: string; type?: string; category?: string; account?: string; from?: string; to?: string; sort?: string }

/** Filters and sorts transactions. A category filter includes its subcategories; amounts sort in base currency. */
export function filterTransactions(list: Transaction[], f: TxFilter, categories: Category[]): Transaction[] {
  const q = f.q?.trim().toLowerCase();
  const cat = f.category ? categories.find((c) => c.id === f.category) : null;
  const from = f.from && isValidISO(f.from) ? f.from : null;
  const to = f.to && isValidISO(f.to) ? f.to : null;
  const out = list.filter((t) => {
    if (f.type) {
      if (f.type === "assets") { if (t.type !== "asset_purchase" && t.type !== "asset_sale") return false; }
      else if (t.type !== f.type) return false;
    }
    if (cat) {
      if (cat.parentId ? t.subcategoryId !== cat.id : t.categoryId !== cat.id) return false;
    }
    if (f.account && t.accountId !== f.account && t.toAccountId !== f.account) return false;
    if (from && t.date < from) return false;
    if (to && t.date > to) return false;
    if (q) {
      const hay = [t.description, t.notes, ...t.tags].filter(Boolean).join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const byDate = (a: Transaction, b: Transaction) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt);
  switch (f.sort) {
    case "date_asc": return out.sort(byDate);
    case "amount_desc": return out.sort((a, b) => Math.abs(b.amountBaseMinor) - Math.abs(a.amountBaseMinor) || byDate(b, a));
    case "amount_asc": return out.sort((a, b) => Math.abs(a.amountBaseMinor) - Math.abs(b.amountBaseMinor) || byDate(b, a));
    default: return out.sort((a, b) => byDate(b, a));
  }
}
