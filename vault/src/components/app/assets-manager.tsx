"use client";
import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Archive, ArchiveRestore, History, MoreHorizontal, Pencil, Plus, RefreshCw, ShoppingCart, Trash2, HandCoins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { assetEditSchema, assetSchema, assetTradeSchema, snapshotSchema, type AssetEditInput, type AssetInput, type AssetTradeInput, type SnapshotInput } from "@/lib/validation/schemas";
import { addSnapshot, createAsset, deleteAsset, deleteSnapshot, setAssetArchived, tradeAsset, updateAsset } from "@/app/actions/finance";
import { formatMoney, formatPercent, minorToInput, SUPPORTED_CURRENCIES, CURRENCY_NAME } from "@/lib/finance/money";
import { fmtDate } from "@/lib/finance/dates";
import type { Asset, AssetSnapshot } from "@/lib/finance/types";
import { Field, NativeSelect, handleResult } from "./form-bits";
import { cn } from "@/lib/utils";

export const ASSET_LABEL: Record<Asset["category"], string> = {
  portfolio: "תיק השקעות", stock: "מניות", etf: "קרנות סל", fund: "קרן נאמנות", pension: "פנסיה / השתלמות", deposit: "פיקדון",
  real_estate: "נדל״ן", vehicle: "רכב", crypto: "קריפטו", other: "נכס אחר",
};

export interface AssetView extends Asset { costBasisMinor: number | null; gainMinor: number | null; gainPct: number | null; baseMinor: number | null; txCount: number; snapshots: AssetSnapshot[] }
interface AccountLite { id: string; name: string; currency: string; archived: boolean }

type Mode = { kind: "new" } | { kind: "edit"; a: AssetView } | { kind: "value"; a: AssetView } | { kind: "buy"; a: AssetView } | { kind: "sell"; a: AssetView } | { kind: "history"; a: AssetView };

export function AssetsManager({ assets, accounts, today }: { assets: AssetView[]; accounts: AccountLite[]; today: string }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [pending, start] = useTransition();
  const close = () => setMode(null);
  const live = assets.filter((a) => !a.archived);
  const archived = assets.filter((a) => a.archived);

  const row = (a: AssetView) => (
    <li key={a.id} className={cn("flex flex-col gap-3 py-4 sm:flex-row sm:items-center", a.archived && "opacity-60")}>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{a.name}</p>
        <p className="truncate text-xs text-muted-foreground">{[ASSET_LABEL[a.category], a.currency !== "ILS" ? a.currency : null, a.isLiquid ? "נזיל" : null].filter(Boolean).join(" · ")}{a.valueUpdatedAt ? ` · עודכן ${fmtDate(a.valueUpdatedAt)}` : " · אין עדכון שווי"}</p>
      </div>
      <dl className="grid grid-cols-3 gap-4 text-sm sm:w-[26rem]">
        <div><dt className="text-[11px] text-muted-foreground">שווי נוכחי</dt><dd className="num">{formatMoney(a.currentValueMinor, a.currency, { cents: "never" })}</dd></div>
        <div><dt className="text-[11px] text-muted-foreground">עלות</dt><dd className="num text-muted-foreground">{a.costBasisMinor != null ? formatMoney(a.costBasisMinor, a.currency, { cents: "never" }) : "—"}</dd></div>
        <div><dt className="text-[11px] text-muted-foreground">שינוי</dt><dd className={cn("num", a.gainMinor == null ? "text-muted-foreground" : a.gainMinor >= 0 ? "text-gain" : "text-loss")} title={a.gainMinor == null ? "אין מחיר רכישה, ולכן אין חישוב תשואה" : undefined}>
          {a.gainMinor == null ? "—" : `${formatMoney(a.gainMinor, a.currency, { cents: "never", sign: true })} (${formatPercent(a.gainPct, 1, true)})`}</dd></div>
      </dl>
      <div className="flex gap-1">
        <Button variant="outline" size="sm" onClick={() => setMode({ kind: "value", a })}><RefreshCw className="size-3.5" />עדכון שווי</Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-8" aria-label={`פעולות: ${a.name}`}><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setMode({ kind: "buy", a })}><ShoppingCart className="size-4" />רכישה מחשבון</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setMode({ kind: "sell", a })}><HandCoins className="size-4" />מכירה לחשבון</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setMode({ kind: "history", a })}><History className="size-4" />היסטוריית שווי</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setMode({ kind: "edit", a })}><Pencil className="size-4" />עריכה</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => start(async () => { handleResult(await setAssetArchived(a.id, !a.archived)); })}>{a.archived ? <><ArchiveRestore className="size-4" />החזרה</> : <><Archive className="size-4" />ארכיון</>}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => { if (confirm(`למחוק את "${a.name}" ואת היסטוריית השווי שלו?`)) start(async () => { handleResult(await deleteAsset(a.id)); }); }}><Trash2 className="size-4" />מחיקה</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );

  const titles: Record<Mode["kind"], string> = { new: "נכס חדש", edit: "עריכת נכס", value: "עדכון שווי", buy: "רכישה מחשבון", sell: "מכירה לחשבון", history: "היסטוריית שווי" };
  const descs: Partial<Record<Mode["kind"], string>> = {
    value: "השווי החדש נשמר בהיסטוריה. שינוי שווי לא נספר כהכנסה או כהוצאה.",
    buy: "הכסף יוצא מהחשבון ונכנס לנכס: השווי הנקי לא משתנה, וזו לא הוצאה צרכנית.",
    sell: "הכסף נכנס לחשבון. רווח ממומש מוצג בנפרד ולא נספר כהכנסה מעבודה.",
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[0.95rem] font-medium">השקעות ונכסים</h2>
        <Button size="sm" onClick={() => setMode({ kind: "new" })}><Plus className="size-4" />נכס חדש</Button>
      </div>
      {live.length === 0 ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">אין עדיין נכסים. הוסיפו תיק השקעות, קרן השתלמות, דירה או רכב.</p>
        : <ul className="divide-y divide-border/70">{live.map(row)}</ul>}
      {archived.length > 0 && <details className="mt-4"><summary className="cursor-pointer text-sm text-muted-foreground">ארכיון ({archived.length})</summary><ul className="divide-y divide-border/70">{archived.map(row)}</ul></details>}

      <Dialog open={!!mode} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{mode && titles[mode.kind]}{mode && "a" in mode ? `: ${mode.a.name}` : ""}</DialogTitle>
            {mode && descs[mode.kind] && <DialogDescription>{descs[mode.kind]}</DialogDescription>}
          </DialogHeader>
          {mode?.kind === "new" && <NewAssetForm accounts={accounts} today={today} onDone={close} />}
          {mode?.kind === "edit" && <EditAssetForm a={mode.a} onDone={close} />}
          {mode?.kind === "value" && <ValueForm a={mode.a} today={today} onDone={close} />}
          {(mode?.kind === "buy" || mode?.kind === "sell") && <TradeForm kind={mode.kind} a={mode.a} accounts={accounts} today={today} onDone={close} />}
          {mode?.kind === "history" && <HistoryList a={mode.a} />}
        </DialogContent>
      </Dialog>
      {pending && <span className="sr-only" role="status">מעדכן…</span>}
    </div>
  );
}

const Actions = ({ pending, onDone, label = "שמירה" }: { pending: boolean; onDone: () => void; label?: string }) => (
  <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="ghost" onClick={onDone}>ביטול</Button><Button type="submit" disabled={pending}>{pending ? "שומר…" : label}</Button></div>
);

function NewAssetForm({ accounts, today, onDone }: { accounts: AccountLite[]; today: string; onDone: () => void }) {
  const [pending, start] = useTransition();
  const form = useForm<AssetInput>({ resolver: zodResolver(assetSchema) as never, defaultValues: { name: "", category: "portfolio", currency: "ILS", currentValue: "", valueDate: today, purchasePrice: "", purchaseDate: "", isLiquid: false, notes: "", fundFromAccountId: "" } });
  const { register, setValue, formState: { errors } } = form;
  const currency = useWatch({ control: form.control, name: "currency" });
  const funded = !!useWatch({ control: form.control, name: "fundFromAccountId" });
  const liquid = useWatch({ control: form.control, name: "isLiquid" });
  const sameCurrency = accounts.filter((a) => !a.archived && a.currency === currency);
  const submit = form.handleSubmit(() => start(async () => { if (handleResult(await createAsset(form.getValues()), form.setError)) onDone(); }));
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <Field label="שם" error={errors.name?.message} className="sm:col-span-2" htmlFor="as-name"><Input id="as-name" autoFocus {...register("name")} placeholder="למשל: קרן השתלמות, דירה בחיפה" /></Field>
      <Field label="קטגוריה" htmlFor="as-cat"><NativeSelect id="as-cat" {...register("category")}>{Object.entries(ASSET_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></Field>
      <Field label="מטבע" htmlFor="as-cur"><NativeSelect id="as-cur" {...register("currency")}>{SUPPORTED_CURRENCIES.map((c) => <option key={c} value={c}>{c} · {CURRENCY_NAME[c]}</option>)}</NativeSelect></Field>
      <Field label="מקור" className="sm:col-span-2" htmlFor="as-src" hint={funded ? "הסכום ירד מהחשבון ויירשם כמחיר הרכישה" : "נכס קיים: רק רישום השווי, בלי תנועת כסף"}>
        <NativeSelect id="as-src" {...register("fundFromAccountId")}>
          <option value="">נכס שכבר בבעלותי</option>
          {sameCurrency.map((a) => <option key={a.id} value={a.id}>רכישה עכשיו מ{a.name}</option>)}
        </NativeSelect>
      </Field>
      <Field label={funded ? "סכום הרכישה" : "שווי נוכחי"} error={errors.currentValue?.message} htmlFor="as-val"><Input id="as-val" inputMode="decimal" {...register("currentValue")} /></Field>
      <Field label={funded ? "תאריך רכישה" : "שווי נכון לתאריך"} error={errors.valueDate?.message} htmlFor="as-vd"><Input id="as-vd" type="date" {...register("valueDate")} /></Field>
      {!funded && <>
        <Field label="מחיר רכישה (לא חובה)" error={errors.purchasePrice?.message} htmlFor="as-pp" hint="בלי מחיר רכישה לא תוצג תשואה"><Input id="as-pp" inputMode="decimal" {...register("purchasePrice")} /></Field>
        <Field label="תאריך רכישה" error={errors.purchaseDate?.message} htmlFor="as-pd"><Input id="as-pd" type="date" {...register("purchaseDate")} /></Field>
      </>}
      <label className="flex items-center gap-3 text-sm sm:col-span-2"><Switch checked={!!liquid} onCheckedChange={(v) => setValue("isLiquid", v)} />נכס נזיל (אפשר לממש תוך ימים, נכלל בכרית הביטחון)</label>
      <Field label="הערות" className="sm:col-span-2" htmlFor="as-notes"><Textarea id="as-notes" rows={2} {...register("notes")} /></Field>
      <Actions pending={pending} onDone={onDone} />
    </form>
  );
}

function EditAssetForm({ a, onDone }: { a: AssetView; onDone: () => void }) {
  const [pending, start] = useTransition();
  const form = useForm<AssetEditInput>({ resolver: zodResolver(assetEditSchema) as never, defaultValues: { name: a.name, category: a.category, purchasePrice: a.purchasePriceMinor != null ? minorToInput(a.purchasePriceMinor) : "", purchaseDate: a.purchaseDate ?? "", isLiquid: a.isLiquid, notes: a.notes ?? "" } });
  const { register, setValue, formState: { errors } } = form;
  const liquid = useWatch({ control: form.control, name: "isLiquid" });
  const submit = form.handleSubmit(() => start(async () => { if (handleResult(await updateAsset(a.id, form.getValues()), form.setError)) onDone(); }));
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <Field label="שם" error={errors.name?.message} className="sm:col-span-2" htmlFor="ea-name"><Input id="ea-name" {...register("name")} /></Field>
      <Field label="קטגוריה" htmlFor="ea-cat"><NativeSelect id="ea-cat" {...register("category")}>{Object.entries(ASSET_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></Field>
      <Field label="מחיר רכישה ראשוני" error={errors.purchasePrice?.message} htmlFor="ea-pp" hint="רכישות ומכירות דרך המערכת מתעדכנות בנפרד"><Input id="ea-pp" inputMode="decimal" {...register("purchasePrice")} /></Field>
      <Field label="תאריך רכישה" htmlFor="ea-pd"><Input id="ea-pd" type="date" {...register("purchaseDate")} /></Field>
      <label className="flex items-center gap-3 self-end pb-2 text-sm"><Switch checked={!!liquid} onCheckedChange={(v) => setValue("isLiquid", v)} />נכס נזיל</label>
      <Field label="הערות" className="sm:col-span-2" htmlFor="ea-notes"><Textarea id="ea-notes" rows={2} {...register("notes")} /></Field>
      <Actions pending={pending} onDone={onDone} />
    </form>
  );
}

function ValueForm({ a, today, onDone }: { a: AssetView; today: string; onDone: () => void }) {
  const [pending, start] = useTransition();
  const form = useForm<SnapshotInput>({ resolver: zodResolver(snapshotSchema) as never, defaultValues: { assetId: a.id, value: minorToInput(a.currentValueMinor), date: today, note: "" } });
  const { register, formState: { errors } } = form;
  const submit = form.handleSubmit(() => start(async () => { if (handleResult(await addSnapshot(form.getValues()), form.setError)) onDone(); }));
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <Field label={`שווי (${a.currency})`} error={errors.value?.message} htmlFor="sv-val"><Input id="sv-val" inputMode="decimal" autoFocus {...register("value")} /></Field>
      <Field label="נכון לתאריך" error={errors.date?.message} htmlFor="sv-date"><Input id="sv-date" type="date" {...register("date")} /></Field>
      <Field label="הערה" className="sm:col-span-2" htmlFor="sv-note"><Input id="sv-note" {...register("note")} placeholder="למשל: לפי דוח רבעוני" /></Field>
      <Actions pending={pending} onDone={onDone} label="שמירת שווי" />
    </form>
  );
}

function TradeForm({ kind, a, accounts, today, onDone }: { kind: "buy" | "sell"; a: AssetView; accounts: AccountLite[]; today: string; onDone: () => void }) {
  const [pending, start] = useTransition();
  const options = accounts.filter((x) => !x.archived && x.currency === a.currency);
  const form = useForm<AssetTradeInput>({ resolver: zodResolver(assetTradeSchema) as never, defaultValues: { assetId: a.id, accountId: options[0]?.id ?? "", amount: "", date: today, sellAll: false, notes: "" } });
  const { register, setValue, formState: { errors } } = form;
  const sellAll = useWatch({ control: form.control, name: "sellAll" });
  const submit = form.handleSubmit(() => start(async () => { if (handleResult(await tradeAsset(kind, form.getValues()), form.setError)) onDone(); }));
  if (!options.length) return <p className="text-sm text-muted-foreground">אין חשבון במטבע {a.currency}. צרו חשבון במטבע הזה כדי לרשום {kind === "buy" ? "רכישה" : "מכירה"}.</p>;
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <Field label={kind === "buy" ? "מחשבון" : "לחשבון"} error={errors.accountId?.message} className="sm:col-span-2" htmlFor="tr-acc"><NativeSelect id="tr-acc" {...register("accountId")}>{options.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</NativeSelect></Field>
      <Field label={kind === "buy" ? "סכום הרכישה" : "תמורת המכירה"} error={errors.amount?.message} htmlFor="tr-amt"><Input id="tr-amt" inputMode="decimal" autoFocus {...register("amount")} /></Field>
      <Field label="תאריך" error={errors.date?.message} htmlFor="tr-date"><Input id="tr-date" type="date" {...register("date")} /></Field>
      {kind === "sell" && <label className="flex items-center gap-3 text-sm sm:col-span-2"><Switch checked={!!sellAll} onCheckedChange={(v) => setValue("sellAll", v)} />מכירת כל הנכס (השווי יתאפס)</label>}
      {kind === "sell" && <p className="text-xs text-muted-foreground sm:col-span-2">שווי רשום כרגע: {formatMoney(a.currentValueMinor, a.currency)}. מכירה חלקית מורידה את התמורה מהשווי ואת החלק היחסי מהעלות.</p>}
      <Field label="הערות" className="sm:col-span-2" htmlFor="tr-notes"><Input id="tr-notes" {...register("notes")} /></Field>
      <Actions pending={pending} onDone={onDone} label={kind === "buy" ? "רישום רכישה" : "רישום מכירה"} />
    </form>
  );
}

function HistoryList({ a }: { a: AssetView }) {
  const [pending, start] = useTransition();
  const list = [...a.snapshots].sort((x, y) => y.asOf.localeCompare(x.asOf) || y.createdAt.localeCompare(x.createdAt));
  if (!list.length) return <p className="text-sm text-muted-foreground">אין עדכוני שווי.</p>;
  return (
    <ul className="divide-y divide-border/70">
      {list.map((s) => (
        <li key={s.id} className="flex items-center gap-3 py-2.5 text-sm">
          <span className="num w-24 text-muted-foreground">{s.asOf.split("-").reverse().join("/")}</span>
          <span className="num flex-1">{formatMoney(s.valueMinor, a.currency)}</span>
          <span className="truncate text-xs text-muted-foreground">{s.note}</span>
          {!s.transactionId && <Button variant="ghost" size="icon" className="size-7" disabled={pending} aria-label="מחיקת עדכון" onClick={() => { if (confirm("למחוק את עדכון השווי?")) start(async () => { handleResult(await deleteSnapshot(s.id)); }); }}><Trash2 className="size-3.5" /></Button>}
        </li>
      ))}
    </ul>
  );
}
