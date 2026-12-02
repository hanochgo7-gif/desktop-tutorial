import { describe, test, expect } from "vitest";
import { parseCardSms } from "@/lib/finance/sms";

const TODAY = "2026-12-02";
const ok = (raw: string) => {
  const r = parseCardSms(raw, TODAY);
  if (!r.ok) throw new Error(`not parsed: ${r.reason} :: ${raw}`);
  return r;
};

describe("card SMS parser", () => {
  test("Isracard-style: amount, merchant and date", () => {
    const r = ok('ישראכרט: בכרטיסך המסתיים ב-1234 אושרה עסקה בסך 150.00 ש"ח בשופרסל דיל ב-01/12/26.');
    expect(r).toMatchObject({ kind: "expense", amountMinor: 150_00, currency: "ILS", merchant: "שופרסל דיל", date: "2026-12-01" });
  });

  test("Max-style: merchant before the amount, English name", () => {
    const r = ok("MAX: בוצעה עסקה ב-WOLT בסך 89.90 ₪ בכרטיס המסתיים 5678");
    expect(r).toMatchObject({ amountMinor: 89_90, currency: "ILS", merchant: "WOLT", date: TODAY });
  });

  test("Cal-style: labelled merchant", () => {
    const r = ok('כאל: אושרה עסקה בכרטיס 4321 על סך 1,250.50 ש"ח בבית העסק: סופר-פארם רמת אביב');
    expect(r).toMatchObject({ amountMinor: 1_250_50, merchant: "סופר-פארם רמת אביב" });
  });

  test("foreign currency is kept as is (converted later with the user's rate)", () => {
    const r = ok("עסקה בחו\"ל בכרטיס 1111 בסך 45.20 USD ב-AMAZON.COM");
    expect(r).toMatchObject({ amountMinor: 45_20, currency: "USD", merchant: "AMAZON.COM" });
    expect(ok("רכישה ב-Booking בסך €120").currency).toBe("EUR");
  });

  test("refunds are recognised", () => {
    expect(ok('התקבל זיכוי בסך 35.00 ש"ח מ-זארה בכרטיס 1234').kind).toBe("refund");
  });

  test("an amount like 5.12 is not taken for the date", () => {
    expect(ok("בוצעה עסקה בסך 5.12 ₪ ב-פנגו").date).toBe(TODAY);
  });

  test("a date in the future of a previous year is moved back (late December, received in January)", () => {
    const r = parseCardSms("עסקה בסך 10 ₪ ב-קפה ב-30/12", "2027-01-02");
    expect(r.ok && r.date).toBe("2026-12-30");
  });

  test("declines, OTP codes and messages without an amount are rejected", () => {
    expect(parseCardSms('עסקה בסך 500 ש"ח בכרטיס 1234 נדחתה', TODAY).ok).toBe(false);
    expect(parseCardSms("קוד האימות שלך הוא 482913", TODAY).ok).toBe(false);
    expect(parseCardSms("החשבונית החודשית שלך מוכנה לצפייה באתר", TODAY).ok).toBe(false);
    expect(parseCardSms("", TODAY).ok).toBe(false);
  });

  test("a missing merchant is allowed (null), the amount still counts", () => {
    const r = ok('בוצע חיוב בסך 79.90 ש"ח בכרטיס המסתיים 9999');
    expect(r.amountMinor).toBe(79_90);
    expect(r.merchant).toBeNull();
  });
});

describe("Apple Wallet amount formats (sent as the amount field)", () => {
  const amount = (a: string) => {
    const r = parseCardSms(`עסקה בסך ${a}`, TODAY);
    return r.ok ? [r.amountMinor, r.currency] : null;
  };
  test("shekels in every order, with direction marks and thousands", () => {
    expect(amount("₪89.90")).toEqual([89_90, "ILS"]);
    expect(amount("89.90 ₪")).toEqual([89_90, "ILS"]);
    expect(amount("‏89.90 ‏₪")).toEqual([89_90, "ILS"]);
    expect(amount("₪1,234.50")).toEqual([1_234_50, "ILS"]);
    expect(amount("89.9")).toEqual([89_90, "ILS"]);
  });
  test("foreign currency and unreadable values", () => {
    expect(amount("$12.00")).toEqual([12_00, "USD"]);
    expect(amount("€7")).toEqual([7_00, "EUR"]);
    expect(amount("abc")).toBeNull();
  });
});
