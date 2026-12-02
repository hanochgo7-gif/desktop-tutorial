// Domain model used by the engine and the UI. Mirrors the database rows (camelCase, money in minor units).

export type AccountType = "bank" | "cash" | "savings" | "investment" | "brokerage" | "deposit" | "credit_card" | "other";
export type TxType = "income" | "expense" | "transfer" | "refund" | "asset_purchase" | "asset_sale" | "liability_payment" | "adjustment";
export type CategoryKind = "income" | "expense";
export type AssetCategory = "portfolio" | "stock" | "etf" | "fund" | "pension" | "deposit" | "real_estate" | "vehicle" | "crypto" | "other";
export type LiabilityType = "loan" | "mortgage" | "credit" | "debt" | "future_payment" | "other";
export type InterestType = "fixed" | "variable" | "prime" | "cpi_linked" | "none";
export type GoalKind = "net_worth" | "savings" | "emergency_fund" | "purchase" | "debt_payoff" | "investment" | "other";
export type GoalStatus = "active" | "achieved" | "paused" | "cancelled";
export type Frequency = "weekly" | "monthly" | "yearly";

/** ISO date "YYYY-MM-DD" */
export type ISODate = string;

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  institution: string | null;
  currency: string;
  openingBalanceMinor: number;
  openingDate: ISODate;
  archived: boolean;
  notes: string | null;
  createdAt: string;
}

export interface Category {
  id: string;
  parentId: string | null;
  kind: CategoryKind;
  name: string;
  icon: string | null;
  color: string | null;
  systemKey: "interest" | "other_expense" | "other_income" | null;
  sortOrder: number;
  archived: boolean;
}

export interface Transaction {
  id: string;
  type: TxType;
  amountMinor: number;
  currency: string;
  fxRate: number;
  amountBaseMinor: number;
  date: ISODate;
  accountId: string;
  toAccountId: string | null;
  toAmountMinor: number | null;
  categoryId: string | null;
  subcategoryId: string | null;
  assetId: string | null;
  liabilityId: string | null;
  assetCostDeltaMinor: number | null;
  realizedGainMinor: number | null;
  refundOfId: string | null;
  recurringId: string | null;
  description: string | null;
  notes: string | null;
  tags: string[];
  createdAt: string;
  source?: "manual" | "sms" | "import";
}

export interface Asset {
  id: string;
  name: string;
  category: AssetCategory;
  currency: string;
  purchasePriceMinor: number | null;
  purchaseDate: ISODate | null;
  currentValueMinor: number;
  valueUpdatedAt: ISODate | null;
  isLiquid: boolean;
  archived: boolean;
  notes: string | null;
  createdAt: string;
}

export interface AssetSnapshot {
  id: string;
  assetId: string;
  asOf: ISODate;
  valueMinor: number;
  note: string | null;
  transactionId: string | null;
  createdAt: string;
}

export interface Liability {
  id: string;
  name: string;
  type: LiabilityType;
  lender: string | null;
  currency: string;
  originalAmountMinor: number;
  currentBalanceMinor: number;
  interestRate: number | null;
  interestType: InterestType;
  startDate: ISODate | null;
  endDate: ISODate | null;
  monthlyPaymentMinor: number | null;
  nextPaymentDate: ISODate | null;
  archived: boolean;
  notes: string | null;
  createdAt: string;
}

export interface LiabilityPayment {
  id: string;
  liabilityId: string;
  transactionId: string;
  date: ISODate;
  principalMinor: number;
  interestMinor: number;
}

export interface Budget {
  id: string;
  month: ISODate; // first of month
  categoryId: string | null; // null = overall
  amountMinor: number;
}

export interface Goal {
  id: string;
  name: string;
  kind: GoalKind;
  targetMinor: number;
  currentMinor: number;
  targetDate: ISODate | null;
  monthlyContributionMinor: number | null;
  status: GoalStatus;
  linkedAccountId: string | null;
  linkedLiabilityId: string | null;
  notes: string | null;
  createdAt: string;
}

export interface RecurringTransaction {
  id: string;
  type: "income" | "expense" | "transfer";
  amountMinor: number;
  accountId: string;
  toAccountId: string | null;
  toAmountMinor: number | null;
  categoryId: string | null;
  subcategoryId: string | null;
  description: string | null;
  frequency: Frequency;
  intervalCount: number;
  startDate: ISODate;
  nextDate: ISODate;
  endDate: ISODate | null;
  active: boolean;
  tags: string[];
}

export interface ExchangeRate {
  id: string;
  currency: string;
  rateToBase: number;
  asOf: ISODate;
}

export interface Profile {
  id: string;
  displayName: string | null;
  baseCurrency: string;
  monthlySavingsTargetMinor: number | null;
}

/** Everything the engine needs about one user. */
export interface Dataset {
  profile: Profile | null;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  assets: Asset[];
  snapshots: AssetSnapshot[];
  liabilities: Liability[];
  payments: LiabilityPayment[];
  budgets: Budget[];
  goals: Goal[];
  recurring: RecurringTransaction[];
  rates: ExchangeRate[];
}

export const emptyDataset = (): Dataset => ({
  profile: null, accounts: [], categories: [], transactions: [], assets: [], snapshots: [], liabilities: [],
  payments: [], budgets: [], goals: [], recurring: [], rates: [],
});
