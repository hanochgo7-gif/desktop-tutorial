"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { LogOut, Menu, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { NAV, isActive } from "./nav";
import { ThemeToggle } from "./theme-toggle";
import { TransactionForm, type TxFormData } from "./transaction-form";
import type { TransactionInput } from "@/lib/validation/schemas";
import { signOut } from "@/app/actions/auth";

type OpenTx = (opts?: { initial?: Partial<TransactionInput>; editId?: string; title?: string }) => void;
const TxContext = createContext<{ open: OpenTx; data: TxFormData } | null>(null);
export function useTxDialog() {
  const c = useContext(TxContext);
  if (!c) throw new Error("useTxDialog outside the app shell");
  return c;
}

function Wordmark({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("flex items-center gap-2.5", className)} aria-label="VAULT, לסקירה הכללית">
      <svg viewBox="0 0 64 64" className="size-7" aria-hidden><rect width="64" height="64" rx="14" className="fill-foreground/[0.06]" /><path d="M16 18h7.5L32 40.5 40.5 18H48L35.5 47h-7z" className="fill-gain" /></svg>
      <span className="text-[0.95rem] font-semibold tracking-[0.32em]" dir="ltr">VAULT</span>
    </Link>
  );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <ul className="flex flex-col gap-0.5">
      {NAV.map((item) => {
        const active = isActive(pathname, item.href);
        const Icon = item.icon;
        return (
          <li key={item.href}>
            <Link href={item.href} onClick={onNavigate} aria-current={active ? "page" : undefined}
              className={cn("group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                active ? "bg-sidebar-accent text-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground")}>
              {active && <span className="absolute inset-y-2 right-0 w-[2px] rounded-full bg-gain" aria-hidden />}
              <Icon className={cn("size-4 shrink-0", active ? "text-gain" : "")} />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function AppShell({ email, txData, children }: { email: string | null; txData: TxFormData; children: React.ReactNode }) {
  const [txOpen, setTxOpen] = useState(false);
  const [txOpts, setTxOpts] = useState<Parameters<OpenTx>[0]>();
  // every open gets a fresh dialog instance: reopening during the previous one's exit animation would otherwise
  // let the old instance's focus return close the new one
  const [txSeq, setTxSeq] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();

  const seqRef = useRef(0);
  const open: OpenTx = useCallback((opts) => { seqRef.current += 1; setTxOpts(opts); setTxSeq(seqRef.current); setTxOpen(true); }, []);
  /** Closes the dialog only if it is still the one that asked (a slow save never closes a newer dialog). */
  const closeIf = useCallback((seq: number) => { if (seqRef.current === seq) setTxOpen(false); }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key.toLowerCase() === "n" && !e.metaKey && !e.ctrlKey && !e.altKey && !/input|textarea|select/i.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const primaryMobile = [NAV[0], NAV[1], NAV[2], NAV[4]];

  return (
    <TxContext value={{ open, data: txData }}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:right-3 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">דילוג לתוכן</a>
      <div className="flex min-h-dvh">
        {/* desktop sidebar (right side in RTL) */}
        <aside className="no-print sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-l border-sidebar-border bg-sidebar px-3 py-5 lg:flex" aria-label="ניווט ראשי">
          <Wordmark className="mb-7 px-3" />
          <Button onClick={() => open()} className="mb-5 h-10 justify-start gap-2 rounded-lg" title="קיצור מקלדת: N">
            <Plus className="size-4" />הוספת תנועה<kbd className="ms-auto rounded border border-primary-foreground/25 px-1.5 text-[10px] opacity-70">N</kbd>
          </Button>
          <nav className="flex-1 overflow-y-auto"><NavLinks /></nav>
          <div className="mt-4 border-t border-sidebar-border pt-3">
            <p className="truncate px-3 pb-2 text-xs text-muted-foreground" dir="ltr" title={email ?? ""}>{email}</p>
            <div className="flex items-center gap-1">
              <ThemeToggle withLabel />
              <form action={signOut} className="ms-auto"><Button type="submit" variant="ghost" size="icon" aria-label="יציאה" title="יציאה" className="text-muted-foreground"><LogOut className="size-4" /></Button></form>
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* mobile top bar */}
          <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/85 px-4 backdrop-blur-md lg:hidden">
            <Wordmark />
            <div className="flex items-center gap-1">
              <ThemeToggle />
              <Button variant="ghost" size="icon" aria-label="תפריט" onClick={() => setMenuOpen(true)}><Menu className="size-5" /></Button>
            </div>
          </header>

          <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1240px] flex-1 px-4 pt-6 pb-28 outline-none md:px-8 md:pt-10 lg:pb-14">
            {children}
          </main>
        </div>
      </div>

      {/* mobile bottom bar */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t bg-background/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden" aria-label="ניווט מהיר">
        <ul className="grid grid-cols-5 items-end">
          {primaryMobile.slice(0, 2).map((item) => <MobileTab key={item.href} item={item} active={isActive(pathname, item.href)} />)}
          <li className="flex justify-center">
            <button onClick={() => open()} aria-label="הוספת תנועה" className="-mt-5 flex size-13 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/25 ring-4 ring-background transition-transform active:scale-95">
              <Plus className="size-6" />
            </button>
          </li>
          {primaryMobile.slice(2).map((item) => <MobileTab key={item.href} item={item} active={isActive(pathname, item.href)} />)}
        </ul>
      </nav>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="right" className="w-[82vw] max-w-xs bg-sidebar p-4">
          <SheetHeader className="p-0 pb-4"><SheetTitle className="sr-only">תפריט</SheetTitle><Wordmark /></SheetHeader>
          <nav aria-label="ניווט ראשי"><NavLinks onNavigate={() => setMenuOpen(false)} /></nav>
          <div className="mt-auto border-t pt-3">
            <p className="truncate pb-2 text-xs text-muted-foreground" dir="ltr">{email}</p>
            <form action={signOut}><Button type="submit" variant="ghost" className="w-full justify-start gap-2 text-muted-foreground"><LogOut className="size-4" />יציאה</Button></form>
          </div>
        </SheetContent>
      </Sheet>

      <Dialog key={txSeq} open={txOpen} onOpenChange={setTxOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-medium">{txOpts?.title ?? (txOpts?.editId ? "עריכת תנועה" : "תנועה חדשה")}</DialogTitle>
            <DialogDescription>{txOpts?.editId ? "השינויים יעדכנו את היתרות והדוחות מיד." : "הקלידו בשורה אחת, או מלאו את הטופס."}</DialogDescription>
          </DialogHeader>
          {txOpen && <TransactionForm key={txOpts?.editId ?? JSON.stringify(txOpts?.initial ?? {})} data={txData} initial={txOpts?.initial} editId={txOpts?.editId} onDone={() => closeIf(txSeq)} />}
        </DialogContent>
      </Dialog>
    </TxContext>
  );
}

function MobileTab({ item, active }: { item: (typeof NAV)[number]; active: boolean }) {
  const Icon = item.icon;
  const short: Record<string, string> = { "/": "סקירה", "/transactions": "תנועות", "/budget": "תקציב", "/assets": "נכסים" };
  return (
    <li>
      <Link href={item.href} aria-current={active ? "page" : undefined} className={cn("flex flex-col items-center gap-1 py-2.5 text-[11px]", active ? "text-foreground" : "text-muted-foreground")}>
        <Icon className={cn("size-5", active && "text-gain")} />{short[item.href] ?? item.label}
      </Link>
    </li>
  );
}

/** A button anywhere in the app that opens the transaction dialog. */
export function AddTxButton({ children, initial, title, className, variant = "default", size = "default" }: {
  children?: React.ReactNode; initial?: Partial<TransactionInput>; title?: string; className?: string;
  variant?: React.ComponentProps<typeof Button>["variant"]; size?: React.ComponentProps<typeof Button>["size"];
}) {
  const { open } = useTxDialog();
  return <Button variant={variant} size={size} className={className} onClick={() => open({ initial, title })}>{children ?? <><Plus className="size-4" />הוספת תנועה</>}</Button>;
}
