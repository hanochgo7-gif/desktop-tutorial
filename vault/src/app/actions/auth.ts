"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { authSchema, emailSchema, passwordSchema } from "@/lib/validation/schemas";
import { validate, type ActionResult } from "@/lib/data/action-utils";

async function origin() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

/** Only same-site relative paths are allowed as a post-login destination (no open redirects). */
function safeNext(next: unknown) {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

function authError(message: string): string {
  if (/invalid login credentials/i.test(message)) return "האימייל או הסיסמה שגויים.";
  if (/email not confirmed/i.test(message)) return "צריך לאשר את כתובת האימייל. בדקו את תיבת הדואר.";
  if (/already registered|already exists/i.test(message)) return "כבר קיים משתמש עם האימייל הזה. אפשר להתחבר או לאפס סיסמה.";
  if (/rate limit|too many/i.test(message)) return "יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.";
  if (/weak|pwned|password/i.test(message)) return "הסיסמה חלשה מדי. בחרו סיסמה ארוכה ולא נפוצה.";
  return "הפעולה נכשלה. נסו שוב.";
}

export async function signIn(input: { email: string; password: string; next?: string }): Promise<ActionResult> {
  const v = validate(authSchema, input);
  if (!v.ok) return v.result;
  const sb = await createClient();
  const { error } = await sb.auth.signInWithPassword(v.data);
  if (error) return { ok: false, error: authError(error.message) };
  redirect(safeNext(input.next));
}

export async function signUp(input: { email: string; password: string }): Promise<ActionResult<{ confirm: boolean }>> {
  const v = validate(authSchema, input);
  if (!v.ok) return v.result;
  const sb = await createClient();
  const { data, error } = await sb.auth.signUp({ ...v.data, options: { emailRedirectTo: `${await origin()}/auth/callback` } });
  if (error) return { ok: false, error: authError(error.message) };
  if (data.session) redirect("/");
  // Supabase answers a repeated sign-up like a new one (to hide which emails exist) but sends no email:
  // a user with no identities means the address is already registered.
  if (data.user && (data.user.identities?.length ?? 0) === 0) {
    return { ok: false, error: "כבר קיים חשבון עם האימייל הזה. היכנסו עם הסיסמה, או לחצו על \"שכחתי סיסמה\" כדי לבחור סיסמה חדשה." };
  }
  return { ok: true, message: "שלחנו אליכם אימייל לאישור החשבון. אחרי האישור אפשר להתחבר.", data: { confirm: true } };
}

export async function requestPasswordReset(input: { email: string }): Promise<ActionResult> {
  const v = validate(emailSchema, input);
  if (!v.ok) return v.result;
  const sb = await createClient();
  await sb.auth.resetPasswordForEmail(v.data.email, { redirectTo: `${await origin()}/auth/callback?next=/auth/reset-password` });
  // same answer whether or not the address exists, so the form can't be used to discover accounts
  return { ok: true, message: "אם הכתובת רשומה, נשלח אליה קישור לאיפוס סיסמה." };
}

export async function updatePassword(input: { password: string }): Promise<ActionResult> {
  const v = validate(passwordSchema, input);
  if (!v.ok) return v.result;
  const sb = await createClient();
  const { error } = await sb.auth.updateUser({ password: v.data.password });
  if (error) return { ok: false, error: authError(error.message) };
  return { ok: true, message: "הסיסמה עודכנה" };
}

export async function signOut() {
  const sb = await createClient();
  await sb.auth.signOut();
  redirect("/login");
}
