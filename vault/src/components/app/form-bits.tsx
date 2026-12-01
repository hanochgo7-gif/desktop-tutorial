"use client";
import { useId } from "react";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import type { Category } from "@/lib/finance/types";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/data/action-utils";
import type { FieldValues, Path, UseFormSetError } from "react-hook-form";

export function Field({ label, error, hint, children, className, htmlFor }: { label: string; error?: string; hint?: React.ReactNode; children: React.ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={htmlFor} className="text-xs font-normal text-muted-foreground">{label}</Label>
      {children}
      {error ? <p role="alert" className="text-xs text-loss">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** Native select: best on mobile, fully RTL, accessible. Styled to match the inputs. */
export function NativeSelect({ className, invalid, ...props }: React.ComponentProps<"select"> & { invalid?: boolean }) {
  return (
    <select
      {...props}
      aria-invalid={invalid || undefined}
      className={cn(
        "h-9 w-full rounded-md border border-input bg-transparent px-2.5 text-sm shadow-xs outline-none transition-[color,box-shadow]",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40 aria-invalid:border-loss dark:bg-input/30",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
    />
  );
}

/** Category <option>s. `flat` renders subcategories indented instead of in <optgroup>s, for use inside an <optgroup>
 *  (optgroups can't nest: the browser would flatten them and React hydration would fail). */
export function CategoryOptions({ categories, kind, flat = false }: { categories: Category[]; kind: "income" | "expense"; flat?: boolean }) {
  const top = categories.filter((c) => c.kind === kind && !c.parentId && !c.archived);
  if (flat) {
    return (
      <>
        {top.flatMap((c) => [
          <option key={c.id} value={c.id}>{c.name}</option>,
          ...categories.filter((s) => s.parentId === c.id && !s.archived).map((s) => <option key={s.id} value={s.id}>{"\u00a0\u00a0· "}{s.name}</option>),
        ])}
      </>
    );
  }
  return (
    <>
      {top.map((c) => {
        const subs = categories.filter((s) => s.parentId === c.id && !s.archived);
        if (!subs.length) return <option key={c.id} value={c.id}>{c.name}</option>;
        return (
          <optgroup key={c.id} label={c.name}>
            <option value={c.id}>{c.name} (כללי)</option>
            {subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </optgroup>
        );
      })}
    </>
  );
}

export function useFieldId() { return useId(); }

/** Shows the server's verdict: a toast, and field errors back on the form. Returns true on success. */
export function handleResult<T extends FieldValues>(res: ActionResult<unknown>, setError?: UseFormSetError<T>): boolean {
  if (res.ok) {
    if (res.message) toast.success(res.message);
    return true;
  }
  if (res.fieldErrors && setError) {
    for (const [k, m] of Object.entries(res.fieldErrors)) setError(k as Path<T>, { message: m });
  }
  toast.error(res.error);
  return false;
}
