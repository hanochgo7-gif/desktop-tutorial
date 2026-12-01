// Quick entry: "הוצאה | 120 ₪ | מסעדות | היום" or "120 קפה אתמול" → a draft the user confirms before saving.
import { addDays, isValidISO } from "./dates";
import { parseMoney } from "./money";
import type { Category, ISODate } from "./types";

export interface QuickDraft {
  type: "income" | "expense" | "transfer";
  amountMinor: number | null;
  currency: string | null;
  date: ISODate;
  categoryId: string | null; // top-level or subcategory id
  description: string;
  recognized: { type: boolean; amount: boolean; category: boolean; date: boolean };
}

const TYPE_WORDS: Record<string, QuickDraft["type"]> = {
  "הוצאה": "expense", "הוצאתי": "expense", "שילמתי": "expense", "קניתי": "expense", "-": "expense",
  "הכנסה": "income", "קיבלתי": "income", "נכנס": "income", "+": "income",
  "העברה": "transfer", "העברתי": "transfer",
};
const CURRENCY_WORDS: Record<string, string> = { "₪": "ILS", "ש\"ח": "ILS", "ש״ח": "ILS", "שח": "ILS", "שקל": "ILS", "שקלים": "ILS", "ils": "ILS", "nis": "ILS", "$": "USD", "דולר": "USD", "usd": "USD", "€": "EUR", "יורו": "EUR", "אירו": "EUR", "eur": "EUR" };
const SYNONYMS: Record<string, string[]> = {
  "מסעדות": ["מסעדה", "מסעדות", "אוכל בחוץ", "ארוחה"], "בתי קפה": ["קפה", "בית קפה", "קפה ומאפה"], "משלוחים": ["וולט", "wolt", "משלוח", "תן ביס", "10ביס"],
  "סופרמרקט": ["סופר", "סופרמרקט", "קניות לבית", "שופרסל", "רמי לוי"], "דלק": ["דלק", "תדלוק", "בנזין"], "חניה": ["חניה", "חנייה", "פנגו"],
  "תחבורה ציבורית": ["רב קו", "רכבת", "אוטובוס", "מונית", "גט"], "שכירות": ["שכירות", "שכר דירה", "שכ\"ד"],
  "חשמל": ["חשמל"], "מים": ["מים"], "ארנונה": ["ארנונה"], "משכורת": ["משכורת", "שכר", "תלוש"],
  "תרופות": ["תרופות", "בית מרקחת", "סופר פארם"], "סטרימינג": ["נטפליקס", "netflix", "ספוטיפיי", "spotify", "דיסני"],
  "טלפון ואינטרנט": ["סלולר", "טלפון", "אינטרנט"], "ביגוד והנעלה": ["בגדים", "ביגוד", "נעליים"],
};

const norm = (s: string) => s.toLowerCase().replace(/["'״׳]/g, "").replace(/\s+/g, " ").trim();
/** Hebrew prefixes ו/ב/ל/ה/מ/ש are dropped so "במסעדה" matches "מסעדה". */
const stems = (w: string) => { const n = norm(w); const out = [n]; if (/^[ובלהמש]/.test(n) && n.length > 3) out.push(n.slice(1)); return out; };

function parseDateWord(w: string, today: ISODate): ISODate | null {
  const n = norm(w);
  if (n === "היום") return today;
  if (n === "אתמול") return addDays(today, -1);
  if (n === "שלשום") return addDays(today, -2);
  if (isValidISO(n)) return n;
  const m = /^(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?$/.exec(n);
  if (m) {
    let y = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
    if (y < 100) y += 2000;
    const iso = `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    if (!isValidISO(iso)) return null;
    // "15/12" without a year in early January means last December
    if (!m[3] && iso > today) return `${y - 1}${iso.slice(4)}`;
    return iso;
  }
  return null;
}

function matchCategory(text: string, categories: Category[], kind: "income" | "expense"): Category | null {
  const t = norm(text);
  if (!t) return null;
  const cats = categories.filter((c) => c.kind === kind && !c.archived);
  const words = t.split(" ").flatMap(stems);
  let best: { c: Category; score: number } | null = null;
  const consider = (c: Category, score: number) => { if (!best || score > best.score) best = { c, score }; };
  for (const c of cats) {
    const name = norm(c.name);
    if (t === name) consider(c, 100);
    else if (t.includes(name)) consider(c, 80 + name.length / 100);
    else if (name.split(" ").some((part) => part.length > 2 && words.includes(part))) consider(c, 60 + (c.parentId ? 1 : 0));
    for (const s of SYNONYMS[c.name] ?? []) {
      const sn = norm(s);
      if (t.includes(sn) || words.includes(sn)) consider(c, 70 + sn.length / 100 + (c.parentId ? 1 : 0));
    }
  }
  return best ? (best as { c: Category }).c : null;
}

export function parseQuickEntry(input: string, categories: Category[], today: ISODate, defaultCurrency = "ILS"): QuickDraft {
  const parts = input.includes("|") ? input.split("|").map((p) => p.trim()).filter(Boolean) : input.trim().split(/\s+/);
  let type: QuickDraft["type"] = "expense";
  let typeFound = false, amount: number | null = null, currency: string | null = null, date: ISODate | null = null;
  const rest: string[] = [];

  for (const raw of parts) {
    let p = raw.trim();
    const lower = norm(p);
    if (!typeFound && TYPE_WORDS[lower]) { type = TYPE_WORDS[lower]; typeFound = true; continue; }
    if (!date) { const d = parseDateWord(p, today); if (d) { date = d; continue; } }
    if (CURRENCY_WORDS[lower]) { currency = CURRENCY_WORDS[lower]; continue; }
    if (amount == null) {
      for (const [sym, code] of Object.entries(CURRENCY_WORDS)) {
        if (sym.length <= 3 && (p.startsWith(sym) || p.endsWith(sym))) {
          const stripped = p.startsWith(sym) ? p.slice(sym.length) : p.slice(0, -sym.length);
          if (parseMoney(stripped.trim()) != null) { currency = code; p = stripped.trim(); break; }
        }
      }
      if (/^[+-]?[\d.,]+$/.test(p)) {
        const m = parseMoney(p);
        if (m != null && m !== 0) {
          if (p.startsWith("+") && !typeFound) { type = "income"; typeFound = true; }
          amount = Math.abs(m);
          continue;
        }
      }
    }
    rest.push(raw);
  }

  const text = rest.join(" ");
  const kind = type === "income" ? "income" : "expense";
  let category = type === "transfer" ? null : matchCategory(text, categories, kind);
  // "120 משכורת" without a type word: a matching income category decides the type
  if (!typeFound && !category) {
    const inc = matchCategory(text, categories, "income");
    if (inc) { type = "income"; category = inc; }
  }
  return {
    type, amountMinor: amount, currency: currency ?? defaultCurrency, date: date ?? today, categoryId: category?.id ?? null,
    description: text.trim(), recognized: { type: typeFound || type === "income", amount: amount != null, category: !!category, date: !!date },
  };
}
