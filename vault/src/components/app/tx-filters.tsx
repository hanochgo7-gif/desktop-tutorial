"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { Account, Category } from "@/lib/finance/types";
import { CategoryOptions, NativeSelect } from "./form-bits";

export function TxFilters({ accounts, categories }: { accounts: Account[]; categories: Category[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(sp.toString());
    if (v) next.set(k, v); else next.delete(k);
    next.delete("limit");
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };
  // debounce the search box
  useEffect(() => {
    const id = setTimeout(() => { if ((sp.get("q") ?? "") !== q) set("q", q); }, 300);
    return () => clearTimeout(id);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const active = ["q", "type", "category", "account", "from", "to"].some((k) => sp.get(k));
  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש בתיאור, הערות ותגיות" className="h-10 pe-3 ps-3 pr-9" aria-label="חיפוש" />
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
        <NativeSelect aria-label="סוג" value={sp.get("type") ?? ""} onChange={(e) => set("type", e.target.value)}>
          <option value="">כל הסוגים</option>
          <option value="expense">הוצאות</option>
          <option value="income">הכנסות</option>
          <option value="transfer">העברות</option>
          <option value="refund">החזרים</option>
          <option value="assets">נכסים</option>
          <option value="liability_payment">תשלומי התחייבויות</option>
          <option value="adjustment">התאמות יתרה</option>
        </NativeSelect>
        <NativeSelect aria-label="קטגוריה" value={sp.get("category") ?? ""} onChange={(e) => set("category", e.target.value)}>
          <option value="">כל הקטגוריות</option>
          <optgroup label="הוצאות"><CategoryOptions categories={categories} kind="expense" flat /></optgroup>
          <optgroup label="הכנסות"><CategoryOptions categories={categories} kind="income" flat /></optgroup>
        </NativeSelect>
        <NativeSelect aria-label="חשבון" value={sp.get("account") ?? ""} onChange={(e) => set("account", e.target.value)}>
          <option value="">כל החשבונות</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </NativeSelect>
        <Input type="date" aria-label="מתאריך" value={sp.get("from") ?? ""} onChange={(e) => set("from", e.target.value)} />
        <Input type="date" aria-label="עד תאריך" value={sp.get("to") ?? ""} onChange={(e) => set("to", e.target.value)} />
        <NativeSelect aria-label="מיון" value={sp.get("sort") ?? "date_desc"} onChange={(e) => set("sort", e.target.value === "date_desc" ? "" : e.target.value)}>
          <option value="date_desc">תאריך: חדש לישן</option>
          <option value="date_asc">תאריך: ישן לחדש</option>
          <option value="amount_desc">סכום: גבוה לנמוך</option>
          <option value="amount_asc">סכום: נמוך לגבוה</option>
        </NativeSelect>
      </div>
      {active && (
        <Button variant="ghost" size="sm" className="self-start text-muted-foreground" onClick={() => { setQ(""); router.replace(pathname + (sp.get("tab") ? `?tab=${sp.get("tab")}` : ""), { scroll: false }); }}>
          <X className="size-3.5" />ניקוי סינון
        </Button>
      )}
    </div>
  );
}
