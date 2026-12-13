// Hebrew labels shared by server and client components. They live outside "use client" modules on purpose:
// a constant imported from a client module reaches a server component as a reference, not as its value.
import type { Account, Asset, Liability, TxType } from "./types";

export const TX_TYPE_LABEL: Record<TxType, string> = {
  income: "הכנסה", expense: "הוצאה", transfer: "העברה", refund: "החזר", asset_purchase: "רכישת נכס",
  asset_sale: "מכירת נכס", liability_payment: "תשלום התחייבות", adjustment: "התאמת יתרה",
};

export const ACCOUNT_TYPE_LABEL: Record<Account["type"], string> = {
  bank: "חשבון בנק", cash: "מזומן", savings: "חשבון חיסכון", investment: "תיק השקעות", brokerage: "חשבון מסחר",
  deposit: "פיקדון", credit_card: "כרטיס אשראי", other: "חשבון אחר",
};

export const ASSET_LABEL: Record<Asset["category"], string> = {
  portfolio: "תיק השקעות", stock: "מניות", etf: "קרנות סל", fund: "קרן נאמנות", pension: "פנסיה / השתלמות", deposit: "פיקדון",
  real_estate: "נדל״ן", vehicle: "רכב", crypto: "קריפטו", other: "נכס אחר",
};

export const LIABILITY_LABEL: Record<Liability["type"], string> = { loan: "הלוואה", mortgage: "משכנתא", credit: "יתרת אשראי", debt: "חוב", future_payment: "תשלום עתידי", other: "התחייבות אחרת" };
