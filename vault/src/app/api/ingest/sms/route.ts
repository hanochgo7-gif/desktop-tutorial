import { NextResponse, type NextRequest } from "next/server";
import { createClient as createSupabase } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/env";
import { parseCardSms } from "@/lib/finance/sms";
import { todayISO } from "@/lib/finance/dates";
import { formatMoney } from "@/lib/finance/money";

// Receives a card transaction from the user's iPhone Shortcuts automation and records it. Two forms:
//  • Apple Wallet "Transaction" automation: fields "amount" (e.g. "₪89.90") and "merchant", straight from the trigger.
//  • A card-company SMS: field "text" with the whole message, parsed here.
// Auth is the personal ingest token (body field "token" or "Authorization: Bearer"), checked in the database.
// Replies in plain Hebrew text, so the Shortcut can show it as a notification as is.
const text = (body: string, status = 200) =>
  new NextResponse(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function POST(request: NextRequest) {
  const env = supabaseEnv();
  if (!env) return text("המערכת לא מחוברת למסד הנתונים", 503);
  if (Number(request.headers.get("content-length") ?? 0) > 8_000) return text("ההודעה גדולה מדי", 413);

  let token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
  let message = "";
  let amount = "";
  let merchant = "";
  try {
    const type = request.headers.get("content-type") ?? "";
    if (type.includes("application/json")) {
      const b = (await request.json()) as Record<string, unknown>;
      token ||= String(b.token ?? "");
      message = String(b.text ?? b.message ?? "");
      amount = String(b.amount ?? "");
      merchant = String(b.merchant ?? "");
    } else if (type.includes("form")) {
      const f = await request.formData();
      token ||= String(f.get("token") ?? "");
      message = String(f.get("text") ?? f.get("message") ?? "");
      amount = String(f.get("amount") ?? "");
      merchant = String(f.get("merchant") ?? "");
    } else {
      message = await request.text();
    }
  } catch {
    return text("הבקשה לא תקינה", 400);
  }
  if (!token) return text("חסר קוד אישי", 401);

  const today = todayISO();
  let parsed;
  if (amount.trim()) {
    // Wallet: the trigger gives the amount and merchant separately. A transaction has no id, so the duplicate key is
    // merchant + amount + the minute it arrived: a double-sent automation is recorded once, a second purchase is not lost.
    merchant = merchant.replace(/[\u200e\u200f\u202a-\u202e]/g, "").trim().slice(0, 80);
    const p = parseCardSms(`עסקה בסך ${amount}`, today);
    if (!p.ok) return text(`לא נרשם: לא הצלחתי לקרוא את הסכום "${amount.slice(0, 40)}"`, 200);
    parsed = { ...p, merchant: merchant || null, date: today };
    message = `wallet|${merchant}|${p.amountMinor}|${p.currency}|${new Date().toISOString().slice(0, 16)}`;
  } else {
    parsed = parseCardSms(message, today);
    if (!parsed.ok) return text(`לא נרשם: ${parsed.reason}`, 200);
  }

  const sb = createSupabase(env.url, env.key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.rpc("ingest_card_transaction", {
    p_token: token, p_kind: parsed.kind, p_amount_minor: parsed.amountMinor, p_currency: parsed.currency,
    p_date: parsed.date, p_merchant: parsed.merchant, p_raw: message,
  });
  if (error) {
    if (error.code === "28000") return text("הקוד האישי לא תקין או בוטל. צרו קוד חדש בהגדרות של VAULT.", 401);
    if (/[֐-׿]/.test(error.message)) return text(`לא נרשם: ${error.message}`, 422);
    console.error("ingest failed", error.code);
    return text("לא נרשם: תקלה זמנית. ההודעה לא נשמרה.", 500);
  }
  const r = data as { status: string; kind?: string; amount_minor?: number; currency?: string; merchant?: string | null; category?: string | null };
  if (r.status === "duplicate") return text("ההודעה הזו כבר נרשמה");
  const what = r.kind === "refund" ? "זיכוי" : "הוצאה";
  return text(`נרשמה ${what}: ${formatMoney(r.amount_minor ?? 0, r.currency ?? "ILS")}${r.merchant ? ` · ${r.merchant}` : ""}${r.category ? ` · ${r.category}` : ""}`);
}

export function GET() {
  return text("כתובת לקליטת הודעות SMS מכרטיס אשראי. ההגדרה נמצאת ב-VAULT, בהגדרות.", 405);
}
