import type { TxType } from "./types";

export const TX_TYPE_LABEL: Record<TxType, string> = {
  income: "הכנסה", expense: "הוצאה", transfer: "העברה", refund: "החזר", asset_purchase: "רכישת נכס",
  asset_sale: "מכירת נכס", liability_payment: "תשלום התחייבות", adjustment: "התאמת יתרה",
};
