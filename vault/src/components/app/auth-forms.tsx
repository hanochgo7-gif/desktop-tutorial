"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authSchema, emailSchema, passwordSchema } from "@/lib/validation/schemas";
import { requestPasswordReset, signIn, signUp, updatePassword } from "@/app/actions/auth";
import { Field } from "./form-bits";
import { useRouter } from "next/navigation";

type Mode = "login" | "signup";

function Heading({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-8 space-y-2">
      <p className="text-xs font-semibold tracking-[0.36em] lg:hidden" dir="ltr">VAULT</p>
      <h1 className="font-display text-3xl font-medium">{title}</h1>
      {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function CredentialsForm({ mode, next, linkError }: { mode: Mode; next?: string; linkError?: boolean }) {
  const [pending, start] = useTransition();
  const [error, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const form = useForm<{ email: string; password: string }>({ resolver: zodResolver(authSchema) as never, defaultValues: { email: "", password: "" } });
  const { register, handleSubmit, formState: { errors } } = form;

  const onSubmit = handleSubmit((v) => start(async () => {
    setErr(null);
    const res = mode === "login" ? await signIn({ ...v, next }) : await signUp(v);
    if (!res) return; // redirected
    if (!res.ok) setErr(res.error);
    else if (res.message) setDone(res.message);
  }));

  if (done) {
    return (
      <div>
        <Heading title="בדקו את תיבת הדואר" />
        <p className="text-sm text-muted-foreground">{done}</p>
        <Button asChild variant="secondary" className="mt-6 w-full"><Link href="/login">להתחברות</Link></Button>
      </div>
    );
  }

  return (
    <div>
      <Heading title={mode === "login" ? "כניסה" : "פתיחת חשבון"} sub={mode === "login" ? "ברוכים השבים." : "כמה שניות, ואפשר להתחיל."} />
      {linkError && (
        <p role="status" className="mb-5 rounded-md border border-gain/30 bg-gain/10 px-3 py-2 text-sm">
          אם הגעתם מהקישור במייל, החשבון כבר אושר. נשאר רק להיכנס עם האימייל והסיסמה.
          (הכניסה האוטומטית עובדת רק כשפותחים את הקישור באותו דפדפן שבו נרשמתם.)
        </p>
      )}
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="אימייל" error={errors.email?.message} htmlFor="email">
          <Input id="email" type="email" dir="ltr" autoComplete="email" {...register("email")} aria-invalid={!!errors.email} />
        </Field>
        <Field label="סיסמה" error={errors.password?.message} htmlFor="password" hint={mode === "signup" ? "לפחות 8 תווים" : undefined}>
          <Input id="password" type="password" dir="ltr" autoComplete={mode === "login" ? "current-password" : "new-password"} {...register("password")} aria-invalid={!!errors.password} />
        </Field>
        {error && <p role="alert" className="rounded-md border border-loss/30 bg-loss/10 px-3 py-2 text-sm text-loss">{error}</p>}
        <Button type="submit" disabled={pending} className="h-10">{pending ? "רגע…" : mode === "login" ? "כניסה" : "יצירת חשבון"}</Button>
      </form>
      <div className="mt-6 flex justify-between text-sm text-muted-foreground">
        {mode === "login" ? (
          <>
            <Link href="/signup" className="hover:text-foreground">אין חשבון? הרשמה</Link>
            <Link href="/forgot-password" className="hover:text-foreground">שכחתי סיסמה</Link>
          </>
        ) : <Link href="/login" className="hover:text-foreground">כבר יש חשבון? כניסה</Link>}
      </div>
    </div>
  );
}

export function ForgotForm() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const form = useForm<{ email: string }>({ resolver: zodResolver(emailSchema) as never, defaultValues: { email: "" } });
  const onSubmit = form.handleSubmit((v) => start(async () => {
    const res = await requestPasswordReset(v);
    setMsg(res.ok ? res.message ?? null : res.error);
  }));
  return (
    <div>
      <Heading title="איפוס סיסמה" sub="נשלח אליכם קישור לבחירת סיסמה חדשה." />
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="אימייל" error={form.formState.errors.email?.message} htmlFor="email">
          <Input id="email" type="email" dir="ltr" autoComplete="email" {...form.register("email")} />
        </Field>
        {msg && <p role="status" className="text-sm text-muted-foreground">{msg}</p>}
        <Button type="submit" disabled={pending}>{pending ? "שולח…" : "שליחת קישור"}</Button>
      </form>
      <Link href="/login" className="mt-6 inline-block text-sm text-muted-foreground hover:text-foreground">חזרה לכניסה</Link>
    </div>
  );
}

export function ResetForm() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const form = useForm<{ password: string }>({ resolver: zodResolver(passwordSchema) as never, defaultValues: { password: "" } });
  const onSubmit = form.handleSubmit((v) => start(async () => {
    const res = await updatePassword(v);
    if (res.ok) router.push("/");
    else setErr(res.error);
  }));
  return (
    <div>
      <Heading title="סיסמה חדשה" />
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="סיסמה חדשה" error={form.formState.errors.password?.message ?? err ?? undefined} htmlFor="password">
          <Input id="password" type="password" dir="ltr" autoComplete="new-password" {...form.register("password")} />
        </Field>
        <Button type="submit" disabled={pending}>{pending ? "שומר…" : "שמירה"}</Button>
      </form>
    </div>
  );
}
