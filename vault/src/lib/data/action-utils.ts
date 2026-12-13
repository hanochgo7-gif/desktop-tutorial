import "server-only";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type ActionResult<T = undefined> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

type PgError = { code?: string; message?: string; details?: string | null } | null | undefined;

/** Turns a database error into a message a person can act on. Our own rules already raise Hebrew messages. */
export function dbMessage(e: PgError): string {
  const m = e?.message ?? "";
  if (/[֐-׿]/.test(m)) return m;
  switch (e?.code) {
    case "23505": return "כבר קיים פריט עם אותם פרטים (למשל אותו שם).";
    case "23503":
      return /delete|update/i.test(m)
        ? "לא ניתן למחוק: יש תנועות או נתונים שמקושרים לפריט הזה. אפשר להעביר אותו לארכיון."
        : "פריט מקושר לא נמצא. רעננו את הדף ונסו שוב.";
    case "23514": return "הנתונים לא עברו את בדיקת התקינות במסד הנתונים.";
    case "42501": return "אין הרשאה לפעולה הזו.";
    case "PGRST116": return "הפריט לא נמצא.";
    default: return "הפעולה נכשלה. נסו שוב בעוד רגע.";
  }
}

export function validate<S extends z.ZodType>(schema: S, input: unknown):
  { ok: true; data: z.output<S> } | { ok: false; result: ActionResult<never> } {
  const r = schema.safeParse(input);
  if (r.success) return { ok: true, data: r.data };
  const fieldErrors: Record<string, string> = {};
  for (const issue of r.error.issues) {
    const k = issue.path.join(".") || "_";
    if (!fieldErrors[k]) fieldErrors[k] = issue.message;
  }
  return { ok: false, result: { ok: false, error: "יש שדות שצריך לתקן", fieldErrors } };
}

/** Runs a mutation as the verified user, maps failures to readable errors and refreshes every screen. */
export async function mutate<T = undefined>(
  fn: (sb: Awaited<ReturnType<typeof createClient>>, userId: string) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  try {
    const sb = await createClient();
    const { data } = await sb.auth.getClaims();
    const uid = data?.claims?.sub;
    if (!uid) return { ok: false, error: "פג תוקף ההתחברות. התחברו מחדש." };
    const res = await fn(sb, uid);
    if (res.ok) revalidatePath("/", "layout");
    return res;
  } catch (e) {
    console.error(e);
    return { ok: false, error: "שגיאה לא צפויה. הנתונים לא נשמרו." };
  }
}

export const fail = (e: PgError): ActionResult<never> => ({ ok: false, error: dbMessage(e) });
