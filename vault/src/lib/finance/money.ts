// Exact money: amounts are integers in minor units (agorot / cents). No floating point arithmetic on money.
// Exchange rates are decimals; conversion multiplies with BigInt at 10 decimal places and rounds half away from zero.

export const BASE_CURRENCY = "ILS" as const;
export const SUPPORTED_CURRENCIES = ["ILS", "USD", "EUR", "GBP"] as const;
export type CurrencyCode = string;

export const CURRENCY_SYMBOL: Record<string, string> = { ILS: "₪", USD: "$", EUR: "€", GBP: "£" };
export const CURRENCY_NAME: Record<string, string> = { ILS: "שקל", USD: "דולר", EUR: "אירו", GBP: "ליש״ט" };

const RATE_SCALE = BigInt(10_000_000_000); // 10 decimal places, the column precision

export function assertMinor(n: number, what = "amount"): number {
  if (!Number.isSafeInteger(n)) throw new Error(`${what} must be a safe integer in minor units, got ${n}`);
  return n;
}

/** Parse user input ("1,234.5", "1234", "-12.30", "₪ 99") into minor units, exactly. Returns null when invalid. */
export function parseMoney(input: string | number | null | undefined): number | null {
  if (input == null) return null;
  let s = String(input).trim().replace(/[₪$€£\s,]|ש"ח|ש״ח|ILS|USD|EUR|NIS/gi, "");
  if (!s) return null;
  let neg = false;
  if (s.startsWith("-") || s.startsWith("−")) { neg = true; s = s.slice(1); }
  if (!/^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(s)) return null;
  const [int = "0", frac = ""] = s.split(".");
  const minor = Number(int || "0") * 100 + Number((frac + "00").slice(0, 2));
  if (!Number.isSafeInteger(minor) || minor >= 1e14) return null;
  return neg ? -minor : minor;
}

/** Minor units to a plain decimal string for inputs: 123456 -> "1234.56", 100 -> "1". */
export function minorToInput(minor: number): string {
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const int = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${neg ? "-" : ""}${int}${frac ? "." + String(frac).padStart(2, "0").replace(/0$/, "") : ""}`;
}

function rateToScaled(rate: number | string): bigint {
  const s = typeof rate === "number" ? rate.toFixed(10) : rate;
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s.trim());
  if (!m) throw new Error(`invalid rate ${rate}`);
  const frac = (m[2] ?? "").padEnd(10, "0").slice(0, 10);
  return BigInt(m[1]) * RATE_SCALE + BigInt(frac);
}

/** minor * rate, rounded half away from zero, exactly. */
export function convertMinor(minor: number, rate: number | string): number {
  assertMinor(minor);
  if (rate === 1 || rate === "1") return minor;
  const r = rateToScaled(rate);
  const neg = minor < 0;
  const prod = BigInt(Math.abs(minor)) * r;
  let q = prod / RATE_SCALE;
  if ((prod % RATE_SCALE) * BigInt(2) >= RATE_SCALE) q += BigInt(1);
  const out = Number(q);
  return neg ? -out : out;
}

/** a * num / den rounded half away from zero (for proportional shares), exact for safe integers. */
export function mulDiv(a: number, num: number, den: number): number {
  if (den === 0) throw new Error("division by zero");
  const neg = (a < 0) !== (num < 0) !== (den < 0);
  const p = BigInt(Math.abs(a)) * BigInt(Math.abs(num));
  const d = BigInt(Math.abs(den));
  let q = p / d;
  if ((p % d) * BigInt(2) >= d) q += BigInt(1);
  return neg ? -Number(q) : Number(q);
}

export function sumMinor(values: Iterable<number>): number {
  let s = 0;
  for (const v of values) s += v;
  return assertMinor(s, "sum");
}

/** Ratio as a plain number for display (percentages, rates). Null when the denominator is zero. */
export function ratio(num: number, den: number): number | null {
  return den === 0 ? null : num / den;
}

const fmtCache = new Map<string, Intl.NumberFormat>();
function nf(currency: string, frac: number, compact: boolean) {
  const key = `${currency}|${frac}|${compact}`;
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat("he-IL", compact
      ? { notation: "compact", maximumFractionDigits: 1 }
      : { minimumFractionDigits: frac, maximumFractionDigits: frac });
    fmtCache.set(key, f);
  }
  return f;
}

export type FormatOpts = { sign?: boolean; cents?: "auto" | "always" | "never"; compact?: boolean };

/** "1,234.50 ₪" / "‎-$12" style. The symbol follows the number for ILS, precedes it for others. */
export function formatMoney(minor: number, currency: string = BASE_CURRENCY, opts: FormatOpts = {}): string {
  const { sign = false, cents = "auto", compact = false } = opts;
  const abs = Math.abs(minor);
  const frac = cents === "always" ? 2 : cents === "never" ? 0 : abs % 100 === 0 ? 0 : 2;
  const value = compact ? nf(currency, 0, true).format(abs / 100) : nf(currency, frac, false).format(abs / 100);
  const pre = minor < 0 ? "−" : sign && minor > 0 ? "+" : "";
  const sym = CURRENCY_SYMBOL[currency] ?? currency;
  return currency === "ILS" ? `${pre}${value} ${sym}` : `${pre}${sym}${value}`;
}

export function formatPercent(r: number | null, digits = 1, sign = false): string {
  if (r == null || !Number.isFinite(r)) return "—";
  const v = (r * 100).toFixed(digits).replace(/\.0+$/, "");
  return `${sign && r > 0 ? "+" : ""}${v}%`;
}
