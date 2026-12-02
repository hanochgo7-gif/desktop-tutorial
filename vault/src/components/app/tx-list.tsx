"use client";
import { useState, useTransition } from "react";
import { ArrowLeftRight, Copy, MoreHorizontal, Pencil, Repeat, Trash2, Undo2, TrendingUp, TrendingDown, Landmark, Scale, CircleDollarSign } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney, minorToInput } from "@/lib/finance/money";
import { fmtDateShort, fmtWeekday } from "@/lib/finance/dates";
import type { Account, Category, Transaction } from "@/lib/finance/types";
import { deleteTransaction, updateTransactionMeta } from "@/app/actions/finance";
import { useTxDialog } from "./shell";
import { Field } from "./form-bits";

export const TX_LABEL: Record<Transaction["type"], string> = {
  income: "הכנסה", expense: "הוצאה", transfer: "העברה", refund: "החזר", asset_purchase: "רכישת נכס",
  asset_sale: "מכירת נכס", liability_payment: "תשלום התחייבות", adjustment: "התאמת יתרה",
};
const COMPOUND = new Set(["asset_purchase", "asset_sale", "liability_payment", "adjustment"]);

function TypeIcon({ t, color }: { t: Transaction; color?: string | null }) {
  const Icon = t.type === "transfer" ? ArrowLeftRight : t.type === "refund" ? Undo2 : t.type === "asset_purchase" ? TrendingUp
    : t.type === "asset_sale" ? TrendingDown : t.type === "liability_payment" ? Scale : t.type === "adjustment" ? Landmark : CircleDollarSign;
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full border bg-elevated" aria-hidden>
      {t.type === "income" || t.type === "expense"
        ? <i className="size-2.5 rounded-full" style={{ background: color ?? "var(--chart-2)" }} />
        : <Icon className="size-4 text-muted-foreground" />}
    </span>
  );
}

/** Sign of the transaction from the user's point of view (base currency for flows, account currency otherwise). */
function display(t: Transaction): { minor: number; currency: string; tone: "gain" | "loss" | "none" } {
  switch (t.type) {
    case "income": case "refund": case "asset_sale": return { minor: t.amountMinor, currency: t.currency, tone: "gain" };
    case "adjustment": return { minor: t.amountMinor, currency: t.currency, tone: t.amountMinor >= 0 ? "gain" : "loss" };
    case "transfer": return { minor: t.amountMinor, currency: t.currency, tone: "none" };
    default: return { minor: -t.amountMinor, currency: t.currency, tone: "none" };
  }
}

export function TxList({ transactions, accounts, categories, compact = false, groupByDay = false }: {
  transactions: Transaction[]; accounts: Account[]; categories: Category[]; compact?: boolean; groupByDay?: boolean;
}) {
  const { open } = useTxDialog();
  const [confirm, setConfirm] = useState<Transaction | null>(null);
  const [meta, setMeta] = useState<Transaction | null>(null);
  const [pending, start] = useTransition();
  const acc = (id: string | null) => accounts.find((a) => a.id === id);
  const cat = (id: string | null) => categories.find((c) => c.id === id);

  const edit = (t: Transaction) => {
    if (COMPOUND.has(t.type)) { setMeta(t); return; }
    open({
      editId: t.id,
      initial: {
        type: t.type as "income" | "expense" | "transfer" | "refund", amount: minorToInput(t.amountMinor), accountId: t.accountId,
        toAccountId: t.toAccountId ?? "", toAmount: t.toAmountMinor != null && t.toAccountId && acc(t.toAccountId)?.currency !== t.currency ? minorToInput(t.toAmountMinor) : "",
        categoryId: t.subcategoryId ?? t.categoryId ?? "", date: t.date, description: t.description ?? "", notes: t.notes ?? "", tags: t.tags.join(", "),
      },
    });
  };
  const duplicate = (t: Transaction) => open({
    title: "שכפול תנועה",
    initial: {
      type: t.type as "income" | "expense" | "transfer" | "refund", amount: minorToInput(t.amountMinor), accountId: t.accountId,
      toAccountId: t.toAccountId ?? "", categoryId: t.subcategoryId ?? t.categoryId ?? "", description: t.description ?? "", tags: t.tags.join(", "),
    },
  });
  const remove = (t: Transaction) => start(async () => {
    const res = await deleteTransaction(t.id);
    if (res.ok) toast.success(res.message ?? "נמחק"); else toast.error(res.error);
    setConfirm(null);
  });

  return (
    <>
      <ul className={cn("flex flex-col", !compact && "divide-y divide-border/70")}>
        {transactions.map((t, idx) => {
          const c = cat(t.subcategoryId) ?? cat(t.categoryId);
          const parent = c?.parentId ? cat(c.parentId) : null;
          const d = display(t);
          const title = t.description || (t.type === "transfer" ? `${acc(t.accountId)?.name} ← ${acc(t.toAccountId)?.name}` : c?.name) || TX_LABEL[t.type];
          const sub = [
            t.type !== "income" && t.type !== "expense" ? TX_LABEL[t.type] : (parent ? `${parent.name} · ${c?.name}` : c?.name),
            t.type === "transfer" ? `${acc(t.accountId)?.name} ← ${acc(t.toAccountId)?.name}` : acc(t.accountId)?.name,
            compact ? fmtDateShort(t.date) : null,
          ].filter(Boolean).join(" · ");
          const header = groupByDay && (idx === 0 || transactions[idx - 1].date !== t.date);
          return (
            <li key={t.id} className="contents">
              {header && <div className="sticky top-14 z-10 bg-card/95 py-2 text-xs text-muted-foreground backdrop-blur lg:top-0">{fmtWeekday(t.date)}</div>}
              <div className={cn("group flex items-center gap-3", compact ? "py-2" : "py-3")}>
                <TypeIcon t={t} color={(parent ?? c)?.color} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-sm">
                    {title}
                    {t.recurringId && <Repeat className="size-3 shrink-0 text-muted-foreground" aria-label="תנועה חוזרת" />}
                    {t.source === "sms" && <span className="shrink-0 rounded bg-muted px-1 text-[10px] text-muted-foreground" title="נרשם אוטומטית מ-SMS">SMS</span>}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{sub}</p>
                  {!compact && t.tags.length > 0 && <p className="mt-1 flex flex-wrap gap-1">{t.tags.map((g) => <span key={g} className="rounded bg-muted px-1.5 text-[10px] text-muted-foreground">#{g}</span>)}</p>}
                </div>
                <div className="text-left">
                  <span className={cn("num text-sm", d.tone === "gain" && "text-gain", d.tone === "loss" && "text-loss")}>{formatMoney(d.minor, d.currency, { sign: d.tone === "gain" })}</span>
                  {t.currency !== "ILS" && t.type !== "transfer" && t.type !== "adjustment" && <p className="num text-[10px] text-muted-foreground">{formatMoney(t.type === "income" || t.type === "refund" ? t.amountBaseMinor : -t.amountBaseMinor)}</p>}
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="size-8 text-muted-foreground opacity-70 group-hover:opacity-100" aria-label={`פעולות: ${title}`}><MoreHorizontal className="size-4" /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => edit(t)}><Pencil className="size-4" />עריכה</DropdownMenuItem>
                    {!COMPOUND.has(t.type) && <DropdownMenuItem onSelect={() => duplicate(t)}><Copy className="size-4" />שכפול</DropdownMenuItem>}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={() => setConfirm(t)}><Trash2 className="size-4" />מחיקה</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </li>
          );
        })}
      </ul>

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>למחוק את התנועה?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm && <>{TX_LABEL[confirm.type]} של {formatMoney(confirm.amountMinor, confirm.currency)} מ-{fmtDateShort(confirm.date)}. </>}
              {confirm?.type === "liability_payment" && "יתרת ההתחייבות תחזור לקדמותה. "}
              {(confirm?.type === "asset_purchase" || confirm?.type === "asset_sale") && "עדכון השווי שנוצר מהפעולה יימחק גם הוא. "}
              היתרות והדוחות יתעדכנו, והמחיקה תתועד ביומן השינויים.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ביטול</AlertDialogCancel>
            <AlertDialogAction disabled={pending} onClick={(e) => { e.preventDefault(); if (confirm) remove(confirm); }} className="bg-destructive text-white hover:bg-destructive/90">{pending ? "מוחק…" : "מחיקה"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <MetaDialog tx={meta} onClose={() => setMeta(null)} />
    </>
  );
}

function MetaDialog({ tx, onClose }: { tx: Transaction | null; onClose: () => void }) {
  const [pending, start] = useTransition();
  return (
    <Dialog open={!!tx} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>עריכת {tx ? TX_LABEL[tx.type] : ""}</DialogTitle></DialogHeader>
        {tx && (
          <form className="flex flex-col gap-4" action={(fd) => start(async () => {
            const res = await updateTransactionMeta(tx.id, { description: String(fd.get("description") ?? ""), notes: String(fd.get("notes") ?? ""), tags: String(fd.get("tags") ?? "") });
            if (res.ok) { toast.success(res.message ?? "עודכן"); onClose(); } else toast.error(res.error);
          })}>
            <p className="text-sm text-muted-foreground">בפעולה מסוג זה הסכום קבוע. כדי לשנות סכום, מוחקים ומזינים מחדש.</p>
            <Field label="תיאור" htmlFor="m-desc"><Input id="m-desc" name="description" defaultValue={tx.description ?? ""} maxLength={120} /></Field>
            <Field label="הערות" htmlFor="m-notes"><Textarea id="m-notes" name="notes" defaultValue={tx.notes ?? ""} maxLength={1000} rows={3} /></Field>
            <Field label="תגיות" htmlFor="m-tags"><Input id="m-tags" name="tags" defaultValue={tx.tags.join(", ")} /></Field>
            <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>ביטול</Button><Button type="submit" disabled={pending}>שמירה</Button></div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
