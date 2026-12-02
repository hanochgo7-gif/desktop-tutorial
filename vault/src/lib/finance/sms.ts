// Reads a card-transaction SMS (Isracard, Max, Cal, bank cards…) into amount, currency, merchant and date.
// The wording differs between issuers and changes over time, so the parser looks for the parts instead of matching
// one fixed template. Messages that are not a completed charge (declines, OTP codes, marketing) are rejected.
import { addDays, isValidISO } from "./dates";
import { parseMoney } from "./money";
import type { ISODate } from "./types";

export type SmsParse =
  | { ok: true; kind: "expense" | "refund"; amountMinor: number; currency: string; merchant: string | null; date: ISODate }
  | { ok: false; reason: string };

const CURRENCY: [RegExp, string][] = [
  [/ש"ח|ש״ח|שקלים|שקל|₪|\bILS\b|\bNIS\b/i, "ILS"],
  [/\$|\bUSD\b|דולר/i, "USD"],
  [/€|\bEUR\b|יורו|אירו/i, "EUR"],
  [/£|\bGBP\b|ליש"ט|ליש״ט|פאונד/i, "GBP"],
];
const CUR_TOKEN = String.raw`(?:ש"ח|ש״ח|שקלים|שקל|₪|ILS|NIS|USD|EUR|GBP|\$|€|£|דולר|יורו|אירו)`;
const NUM = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)`;

const NOT_A_CHARGE = /נדח|סורב|לא אושר|לא בוצע|בוטל(?!ה? עסקה)|קוד אימות|קוד חד.?פעמי|סיסמ|verification code|\bOTP\b|declined/i;
const REFUND = /זיכוי|זוכה|החזר|refund|credit(?:ed)?\b/i;

function findAmount(text: string): { minor: number; currency: string; match: string } | null {
  // 1. labelled: "בסך 150.00 ש"ח", "סכום: ₪150", "על סך 1,250.90"
  // 2. a number next to a currency: "150.00 ש"ח", "₪150", "$45.20", "45.20 USD"
  const m = new RegExp(String.raw`(?:בסך|סכום(?:\s+(?:העסקה|החיוב))?|על סך|סך|בסכום של)\s*:?\s*(${CUR_TOKEN})?\s*${NUM}\s*(${CUR_TOKEN})?`, "i").exec(text)
    ?? new RegExp(String.raw`(${CUR_TOKEN})\s*${NUM}|${NUM}\s*(${CUR_TOKEN})`, "i").exec(text);
  if (!m) return null;
  const groups = m.slice(1).filter((g): g is string => !!g);
  const numStr = groups.find((g) => /^\d/.test(g));
  const curStr = groups.find((g) => !/^\d/.test(g)) ?? "";
  const minor = numStr ? parseMoney(numStr) : null;
  if (minor == null || minor <= 0) return null;
  let currency = "ILS";
  for (const [re, code] of CURRENCY) if (re.test(curStr || text)) { currency = code; break; }
  return { minor, currency, match: m[0] };
}

function findDate(text: string, today: ISODate): ISODate {
  const m = /(?<!\d)(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?(?!\d)/.exec(text);
  if (!m) return today;
  let y = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
  if (y < 100) y += 2000;
  const iso = `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  if (!isValidISO(iso)) return today;
  if (!m[3] && iso > addDays(today, 1)) return `${y - 1}${iso.slice(4)}`; // "28/12" received in early January
  if (iso > addDays(today, 1) || iso < addDays(today, -60)) return today; // implausible: trust the receive date
  return iso;
}

const STOP = String.raw`(?=\s*(?:,|\.(?:\s|$)|;|\n|$|\s+ב-?\d|\s+בתאריך|\s+בכרטיס|\s+בסך|\s+סכום|\s+אושר|\s+בוצע|\s+המסתיים|\s+ע"ס|\s+למידע|\s+לפרטים|\s+בשעה|\s+ב?יום))`;

function clean(m: string | undefined): string | null {
  if (!m) return null;
  const s = m.replace(/["'״׳]+$/g, "").replace(/^[-:\s"'״]+/, "").replace(/\s+/g, " ").trim();
  if (!s || s.length < 2 || /^\d+$/.test(s) || /^(?:כרטיס|הכרטיס|כרטיסך|סך|סכום|תאריך)/.test(s)) return null;
  if (new RegExp(String.raw`\d\s*${CUR_TOKEN}|${CUR_TOKEN}\s*\d`).test(s)) return null; // grabbed the amount, not a name
  return s.slice(0, 80);
}

function findMerchant(text: string): string | null {
  const t = text.replace(/\s+/g, " ");
  const patterns = [
    new RegExp(String.raw`(?:בבית העסק|בית עסק|שם בית העסק|אצל|at|merchant)\s*:?\s*(.+?)${STOP}`, "i"),
    new RegExp(String.raw`(?:${CUR_TOKEN})\s+(?:ב-?|ב)(?!כרטיס)([^\d\s].+?)${STOP}`, "i"),
    new RegExp(String.raw`עסקה\s+(?:ב-?|ב)(?!כרטיס)([^\d\s].+?)\s+(?:בסך|על סך|סכום)`, "i"),
    new RegExp(String.raw`(?:רכישה|חיוב|עסקה)\s+(?:ב-|ב)(?!כרטיס)([^\d\s].+?)${STOP}`, "i"),
  ];
  for (const re of patterns) {
    const m = re.exec(t);
    const c = clean(m?.[1]);
    if (c) return c;
  }
  return null;
}

export function parseCardSms(raw: string, today: ISODate): SmsParse {
  const text = (raw ?? "").normalize("NFC").replace(/[‎‏‪-‮]/g, "").trim();
  if (!text) return { ok: false, reason: "ההודעה ריקה" };
  if (text.length > 1000) return { ok: false, reason: "ההודעה ארוכה מדי" };
  if (NOT_A_CHARGE.test(text)) return { ok: false, reason: "לא עסקה שבוצעה (דחייה, ביטול או קוד אימות)" };
  const amount = findAmount(text);
  if (!amount) return { ok: false, reason: "לא נמצא סכום בהודעה" };
  return {
    ok: true,
    kind: REFUND.test(text) ? "refund" : "expense",
    amountMinor: amount.minor,
    currency: amount.currency,
    merchant: findMerchant(text),
    date: findDate(text.replace(amount.match, " "), today), // the amount itself ("5.12") must not read as a date
  };
}
