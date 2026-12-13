import { NextResponse, type NextRequest } from "next/server";
import { loadDataset } from "@/lib/data/load";
import { filterTransactions } from "@/lib/finance/filter";
import { toCsv, decimal } from "@/lib/data/csv";
import { TX_TYPE_LABEL } from "@/lib/finance/labels";

export async function GET(request: NextRequest) {
  const { ds, today } = await loadDataset();
  const sp = request.nextUrl.searchParams;
  const list = filterTransactions(ds.transactions, {
    q: sp.get("q") ?? undefined, type: sp.get("type") ?? undefined, category: sp.get("category") ?? undefined, account: sp.get("account") ?? undefined,
    from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined, sort: "date_asc",
  }, ds.categories);
  const acc = (id: string | null) => ds.accounts.find((a) => a.id === id)?.name ?? "";
  const cat = (id: string | null) => ds.categories.find((c) => c.id === id)?.name ?? "";
  const rows = [["תאריך", "סוג", "סכום", "מטבע", "שער", "סכום בשקלים", "חשבון", "לחשבון", "סכום שהתקבל", "קטגוריה", "תת-קטגוריה", "תיאור", "הערות", "תגיות", "מזהה"]];
  for (const t of list) {
    rows.push([t.date, TX_TYPE_LABEL[t.type], decimal(t.amountMinor), t.currency, String(t.fxRate), decimal(t.amountBaseMinor), acc(t.accountId), acc(t.toAccountId),
      decimal(t.toAmountMinor), cat(t.categoryId), cat(t.subcategoryId), t.description ?? "", t.notes ?? "", t.tags.join(", "), t.id]);
  }
  return new NextResponse(toCsv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="vault-transactions-${today}.csv"`, "Cache-Control": "no-store" },
  });
}
