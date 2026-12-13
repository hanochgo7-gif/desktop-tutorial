import { describe, test, expect } from "vitest";
import { accountBalance, cashFlow, monthFlow, netWorthAt, emergencyCushionMonths, assetReturn, assetCostBasis, rateOn, netWorthSeries } from "@/lib/finance/engine";
import { convertMinor, mulDiv, parseMoney, formatMoney, minorToInput } from "@/lib/finance/money";
import { budgetReport, alertLevel, effectiveBudgets, occurrencesBetween } from "@/lib/finance/budget";
import { goalProgress } from "@/lib/finance/goals";
import { generateInsights } from "@/lib/finance/insights";
import { parseQuickEntry } from "@/lib/finance/quick-add";
import { resolvePeriod, addMonths } from "@/lib/finance/dates";
import type { Account, Category, Dataset, Transaction, Asset, Liability } from "@/lib/finance/types";
import { emptyDataset } from "@/lib/finance/types";

// ---------------------------------------------------------------- fixtures
let seq = 0;
const id = (p: string) => `${p}-${++seq}`;
const cat = (name: string, kind: "income" | "expense" = "expense", extra: Partial<Category> = {}): Category =>
  ({ id: id("c"), parentId: null, kind, name, icon: null, color: null, systemKey: null, sortOrder: 0, archived: false, ...extra });
const acct = (name: string, extra: Partial<Account> = {}): Account =>
  ({ id: id("a"), name, type: "bank", institution: null, currency: "ILS", openingBalanceMinor: 0, openingDate: "2026-01-01", archived: false, notes: null, createdAt: "2026-01-01T00:00:00Z", ...extra });
function tx(p: Partial<Transaction> & Pick<Transaction, "type" | "amountMinor" | "date" | "accountId">): Transaction {
  const fx = p.fxRate ?? 1;
  return {
    id: id("t"), currency: "ILS", fxRate: fx, amountBaseMinor: convertMinor(p.amountMinor, fx), toAccountId: null, toAmountMinor: null,
    categoryId: null, subcategoryId: null, assetId: null, liabilityId: null, assetCostDeltaMinor: null, realizedGainMinor: null,
    refundOfId: null, recurringId: null, description: null, notes: null, tags: [], createdAt: `${p.date}T10:00:00Z`, ...p,
  } as Transaction;
}

function world() {
  const ds: Dataset = emptyDataset();
  const food = cat("מזון"), dining = cat("מסעדות ובתי קפה"), interest = cat("ריבית ועמלות", "expense", { systemKey: "interest" });
  const salary = cat("משכורת", "income");
  const bank = acct("עו\"ש", { openingBalanceMinor: 10_000_00 });
  const savings = acct("חיסכון", { type: "savings" });
  const broker = acct("ברוקר", { type: "brokerage" });
  ds.categories.push(food, dining, interest, salary);
  ds.accounts.push(bank, savings, broker);
  return { ds, food, dining, interest, salary, bank, savings, broker };
}

// ---------------------------------------------------------------- money
describe("exact money", () => {
  test("parses input into minor units without floating point", () => {
    expect(parseMoney("0.1")).toBe(10);
    expect(parseMoney("1,234.56")).toBe(123456);
    expect(parseMoney("₪ 99")).toBe(9900);
    expect(parseMoney("-12.3")).toBe(-1230);
    expect(parseMoney("1.234")).toBeNull();
    expect(parseMoney("abc")).toBeNull();
    expect(minorToInput(123450)).toBe("1234.5");
    expect(minorToInput(100)).toBe("1");
  });
  test("0.1 + 0.2 is exactly 0.3 in minor units", () => {
    expect((parseMoney("0.1") ?? 0) + (parseMoney("0.2") ?? 0)).toBe(parseMoney("0.3"));
  });
  test("conversion rounds half away from zero like Postgres", () => {
    expect(convertMinor(5000, 3.7)).toBe(18500);
    expect(convertMinor(1, 0.5)).toBe(1);
    expect(convertMinor(-1, 0.5)).toBe(-1);
    expect(convertMinor(333, "3.6512")).toBe(1216); // 1215.8496
    expect(mulDiv(2_500_000, 1, 3)).toBe(833_333);
  });
  test("formats shekels after the number and other currencies before it", () => {
    expect(formatMoney(123456)).toBe("1,234.56 ₪");
    expect(formatMoney(100000)).toBe("1,000 ₪");
    expect(formatMoney(-5000, "USD")).toBe("−$50");
  });
});

// ---------------------------------------------------------------- the 13 calculation cases
describe("financial engine", () => {
  test("1. income raises balance and cash flow income", () => {
    const { ds, bank, salary } = world();
    ds.transactions.push(tx({ type: "income", amountMinor: 15_000_00, date: "2026-03-01", accountId: bank.id, categoryId: salary.id }));
    expect(accountBalance(ds, bank)).toBe(25_000_00);
    const f = monthFlow(ds, "2026-03");
    expect(f.incomeMinor).toBe(15_000_00);
    expect(f.expenseMinor).toBe(0);
  });

  test("2. expense lowers balance and counts by category", () => {
    const { ds, bank, food } = world();
    ds.transactions.push(tx({ type: "expense", amountMinor: 450_50, date: "2026-03-05", accountId: bank.id, categoryId: food.id }));
    expect(accountBalance(ds, bank)).toBe(9_549_50);
    const f = monthFlow(ds, "2026-03");
    expect(f.expenseMinor).toBe(450_50);
    expect(f.byCategory.get(food.id)).toBe(450_50);
  });

  test("3. transfer between two accounts is neither income nor expense, net worth unchanged", () => {
    const { ds, bank, savings } = world();
    const before = netWorthAt(ds, "2026-03-31").netWorthMinor;
    ds.transactions.push(tx({ type: "transfer", amountMinor: 3_000_00, date: "2026-03-10", accountId: bank.id, toAccountId: savings.id, toAmountMinor: 3_000_00 }));
    expect(accountBalance(ds, bank)).toBe(7_000_00);
    expect(accountBalance(ds, savings)).toBe(3_000_00);
    const f = monthFlow(ds, "2026-03");
    expect(f.incomeMinor).toBe(0);
    expect(f.expenseMinor).toBe(0);
    expect(netWorthAt(ds, "2026-03-31").netWorthMinor).toBe(before);
  });

  test("4. buying an investment is not a consumer expense; net worth unchanged at purchase", () => {
    const { ds, broker } = world();
    broker.openingBalanceMinor = 50_000_00;
    const etf: Asset = { id: id("as"), name: "S&P 500", category: "etf", currency: "ILS", purchasePriceMinor: null, purchaseDate: null, currentValueMinor: 20_000_00, valueUpdatedAt: "2026-04-01", isLiquid: false, archived: false, notes: null, createdAt: "2026-04-01T00:00:00Z" };
    ds.assets.push(etf);
    const buy = tx({ type: "asset_purchase", amountMinor: 20_000_00, date: "2026-04-01", accountId: broker.id, assetId: etf.id, assetCostDeltaMinor: 20_000_00 });
    ds.transactions.push(buy);
    ds.snapshots.push({ id: id("s"), assetId: etf.id, asOf: "2026-04-01", valueMinor: 20_000_00, note: null, transactionId: buy.id, createdAt: "2026-04-01T10:00:00Z" });
    expect(monthFlow(ds, "2026-04").expenseMinor).toBe(0);
    expect(accountBalance(ds, broker)).toBe(30_000_00);
    const nw = netWorthAt(ds, "2026-04-30");
    expect(nw.investmentsMinor).toBe(20_000_00);
    expect(nw.netWorthMinor).toBe(10_000_00 + 50_000_00); // bank + broker opening, unchanged by the purchase
    expect(assetCostBasis(ds, etf)).toBe(20_000_00);
  });

  test("5. selling an investment is not income from work; realized gain is reported separately", () => {
    const { ds, broker } = world();
    const etf: Asset = { id: id("as"), name: "קרן", category: "etf", currency: "ILS", purchasePriceMinor: 8_000_00, purchaseDate: "2025-01-01", currentValueMinor: 0, valueUpdatedAt: "2026-05-02", isLiquid: false, archived: false, notes: null, createdAt: "2025-01-01T00:00:00Z" };
    ds.assets.push(etf);
    ds.transactions.push(tx({ type: "asset_sale", amountMinor: 10_000_00, date: "2026-05-02", accountId: broker.id, assetId: etf.id, assetCostDeltaMinor: -8_000_00, realizedGainMinor: 2_000_00 }));
    const f = monthFlow(ds, "2026-05");
    expect(f.incomeMinor).toBe(0);
    expect(f.realizedGainsMinor).toBe(2_000_00);
    expect(accountBalance(ds, broker)).toBe(10_000_00);
  });

  test("6. loan payment: principal lowers the liability, only interest is an expense", () => {
    const { ds, bank, interest } = world();
    const loan: Liability = { id: id("l"), name: "הלוואה", type: "loan", lender: null, currency: "ILS", originalAmountMinor: 50_000_00, currentBalanceMinor: 38_200_00, interestRate: 5, interestType: "fixed", startDate: "2025-01-01", endDate: null, monthlyPaymentMinor: 2_000_00, nextPaymentDate: null, archived: false, notes: null, createdAt: "2025-01-01T00:00:00Z" };
    ds.liabilities.push(loan);
    const pay = tx({ type: "liability_payment", amountMinor: 2_000_00, date: "2026-05-10", accountId: bank.id, liabilityId: loan.id, categoryId: interest.id });
    ds.transactions.push(pay);
    ds.payments.push({ id: id("p"), liabilityId: loan.id, transactionId: pay.id, date: "2026-05-10", principalMinor: 1_800_00, interestMinor: 200_00 });
    const f = monthFlow(ds, "2026-05");
    expect(f.expenseMinor).toBe(200_00);
    expect(f.interestMinor).toBe(200_00);
    expect(f.byCategory.get(interest.id)).toBe(200_00);
    expect(accountBalance(ds, bank)).toBe(8_000_00);
    // the liability balance before the payment is reconstructed from payment history
    expect(netWorthAt(ds, "2026-05-09").liabilitiesMinor).toBe(40_000_00);
    expect(netWorthAt(ds, "2026-05-31").liabilitiesMinor).toBe(38_200_00);
    // net worth moves only by the interest
    expect(netWorthAt(ds, "2026-05-31").netWorthMinor - netWorthAt(ds, "2026-05-09").netWorthMinor).toBe(-200_00);
  });

  test("7. a change in asset value moves net worth but not cash flow", () => {
    const { ds } = world();
    const fund: Asset = { id: id("as"), name: "תיק", category: "portfolio", currency: "ILS", purchasePriceMinor: 100_000_00, purchaseDate: "2026-01-01", currentValueMinor: 112_000_00, valueUpdatedAt: "2026-06-30", isLiquid: false, archived: false, notes: null, createdAt: "2026-01-01T00:00:00Z" };
    ds.assets.push(fund);
    ds.snapshots.push(
      { id: id("s"), assetId: fund.id, asOf: "2026-01-01", valueMinor: 100_000_00, note: null, transactionId: null, createdAt: "2026-01-01T00:00:00Z" },
      { id: id("s"), assetId: fund.id, asOf: "2026-06-30", valueMinor: 112_000_00, note: null, transactionId: null, createdAt: "2026-06-30T00:00:00Z" },
    );
    expect(netWorthAt(ds, "2026-06-29").netWorthMinor).toBe(10_000_00 + 100_000_00);
    expect(netWorthAt(ds, "2026-06-30").netWorthMinor).toBe(10_000_00 + 112_000_00);
    expect(monthFlow(ds, "2026-06").incomeMinor).toBe(0);
    const r = assetReturn(ds, fund);
    expect(r?.gainMinor).toBe(12_000_00);
    expect(r?.pct).toBeCloseTo(0.12);
  });

  test("7b. no return is shown without a cost basis", () => {
    const { ds } = world();
    const car: Asset = { id: id("as"), name: "רכב", category: "vehicle", currency: "ILS", purchasePriceMinor: null, purchaseDate: null, currentValueMinor: 60_000_00, valueUpdatedAt: "2026-01-01", isLiquid: false, archived: false, notes: null, createdAt: "2026-01-01T00:00:00Z" };
    ds.assets.push(car);
    expect(assetReturn(ds, car)).toBeNull();
  });

  test("8. foreign-currency expense uses the rate stored on the transaction; balances use the rate of the date", () => {
    const { ds, food } = world();
    const usd = acct("Chase", { currency: "USD", openingBalanceMinor: 1_000_00 });
    ds.accounts.push(usd);
    ds.rates.push({ id: id("r"), currency: "USD", rateToBase: 3.7, asOf: "2026-04-01" }, { id: id("r"), currency: "USD", rateToBase: 3.9, asOf: "2026-06-01" });
    ds.transactions.push(tx({ type: "expense", amountMinor: 50_00, currency: "USD", fxRate: 3.7, date: "2026-04-10", accountId: usd.id, categoryId: food.id }));
    expect(monthFlow(ds, "2026-04").expenseMinor).toBe(185_00);
    expect(accountBalance(ds, usd)).toBe(950_00); // in dollars
    expect(netWorthAt(ds, "2026-04-30").accountsMinor).toBe(10_000_00 + convertMinor(950_00, 3.7));
    expect(netWorthAt(ds, "2026-06-30").accountsMinor).toBe(10_000_00 + convertMinor(950_00, 3.9));
    // a newer rate doesn't rewrite the April expense
    expect(monthFlow(ds, "2026-04").expenseMinor).toBe(185_00);
    expect(rateOn(ds, "USD", "2026-03-01")?.approximate).toBe(true);
    expect(rateOn(ds, "EUR", "2026-03-01")).toBeNull();
  });

  test("8b. holdings in a currency without any rate are flagged, not silently valued", () => {
    const { ds } = world();
    ds.accounts.push(acct("יורו", { currency: "EUR", openingBalanceMinor: 100_00 }));
    const nw = netWorthAt(ds, "2026-04-30");
    expect(nw.missingRates).toEqual(["EUR"]);
    expect(nw.netWorthMinor).toBe(10_000_00);
  });

  test("9. a refund reduces the expense of its category and is not income", () => {
    const { ds, bank, dining } = world();
    ds.transactions.push(
      tx({ type: "expense", amountMinor: 400_00, date: "2026-03-05", accountId: bank.id, categoryId: dining.id }),
      tx({ type: "refund", amountMinor: 150_00, date: "2026-03-07", accountId: bank.id, categoryId: dining.id }),
    );
    const f = monthFlow(ds, "2026-03");
    expect(f.expenseMinor).toBe(250_00);
    expect(f.incomeMinor).toBe(0);
    expect(f.byCategory.get(dining.id)).toBe(250_00);
    expect(f.refundsMinor).toBe(150_00);
    expect(accountBalance(ds, bank)).toBe(10_000_00 - 250_00);
  });

  test("10. deleting a transaction removes all its effects", () => {
    const { ds, bank, food } = world();
    const t = tx({ type: "expense", amountMinor: 300_00, date: "2026-03-05", accountId: bank.id, categoryId: food.id });
    ds.transactions.push(t);
    expect(accountBalance(ds, bank)).toBe(9_700_00);
    ds.transactions = ds.transactions.filter((x) => x.id !== t.id);
    expect(accountBalance(ds, bank)).toBe(10_000_00);
    expect(monthFlow(ds, "2026-03").expenseMinor).toBe(0);
    expect(monthFlow(ds, "2026-03").byCategory.size).toBe(0);
  });

  test("11. savings rate = (income − expense) / income, null without income", () => {
    const { ds, bank, salary, food } = world();
    expect(monthFlow(ds, "2026-03").savingsRate).toBeNull();
    ds.transactions.push(
      tx({ type: "income", amountMinor: 20_000_00, date: "2026-03-01", accountId: bank.id, categoryId: salary.id }),
      tx({ type: "expense", amountMinor: 15_000_00, date: "2026-03-02", accountId: bank.id, categoryId: food.id }),
    );
    expect(monthFlow(ds, "2026-03").savingsRate).toBeCloseTo(0.25);
  });

  test("12. net worth = assets − liabilities, with negative accounts counted as liabilities", () => {
    const { ds, savings } = world();
    savings.openingBalanceMinor = 40_000_00;
    ds.accounts.push(acct("ויזה", { type: "credit_card", openingBalanceMinor: -3_000_00 }));
    ds.liabilities.push({ id: id("l"), name: "משכנתא", type: "mortgage", lender: null, currency: "ILS", originalAmountMinor: 900_000_00, currentBalanceMinor: 700_000_00, interestRate: 4, interestType: "prime", startDate: "2020-01-01", endDate: null, monthlyPaymentMinor: 5_000_00, nextPaymentDate: null, archived: false, notes: null, createdAt: "2020-01-01T00:00:00Z" });
    const home: Asset = { id: id("as"), name: "דירה", category: "real_estate", currency: "ILS", purchasePriceMinor: null, purchaseDate: null, currentValueMinor: 2_000_000_00, valueUpdatedAt: "2026-01-01", isLiquid: false, archived: false, notes: null, createdAt: "2026-01-01T00:00:00Z" };
    ds.assets.push(home);
    ds.snapshots.push({ id: id("s"), assetId: home.id, asOf: "2026-01-01", valueMinor: 2_000_000_00, note: null, transactionId: null, createdAt: "2026-01-01T00:00:00Z" });
    const nw = netWorthAt(ds, "2026-02-01");
    expect(nw.assetsMinor).toBe(10_000_00 + 40_000_00 + 2_000_000_00);
    expect(nw.liabilitiesMinor).toBe(3_000_00 + 700_000_00);
    expect(nw.netWorthMinor).toBe(nw.assetsMinor - nw.liabilitiesMinor);
    expect(nw.liquidMinor).toBe(50_000_00);
  });

  test("12b. no double counting: an account appears once even when it has transfers in and out", () => {
    const { ds, bank, savings } = world();
    ds.transactions.push(
      tx({ type: "transfer", amountMinor: 1_000_00, date: "2026-03-01", accountId: bank.id, toAccountId: savings.id, toAmountMinor: 1_000_00 }),
      tx({ type: "transfer", amountMinor: 400_00, date: "2026-03-02", accountId: savings.id, toAccountId: bank.id, toAmountMinor: 400_00 }),
    );
    expect(netWorthAt(ds, "2026-03-31").assetsMinor).toBe(10_000_00);
  });

  test("13. moving between months: each month counts only its own dates", () => {
    const { ds, bank, food } = world();
    ds.transactions.push(
      tx({ type: "expense", amountMinor: 100_00, date: "2026-01-31", accountId: bank.id, categoryId: food.id }),
      tx({ type: "expense", amountMinor: 200_00, date: "2026-02-01", accountId: bank.id, categoryId: food.id }),
      tx({ type: "expense", amountMinor: 300_00, date: "2026-02-28", accountId: bank.id, categoryId: food.id }),
      tx({ type: "expense", amountMinor: 400_00, date: "2026-03-01", accountId: bank.id, categoryId: food.id }),
    );
    expect(monthFlow(ds, "2026-01").expenseMinor).toBe(100_00);
    expect(monthFlow(ds, "2026-02").expenseMinor).toBe(500_00);
    expect(monthFlow(ds, "2026-03").expenseMinor).toBe(400_00);
    expect(cashFlow(ds, "2026-01-01", "2026-03-31").expenseMinor).toBe(1_000_00);
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(accountBalance(ds, bank, "2026-02-15")).toBe(10_000_00 - 300_00);
  });

  test("balance adjustments change balances but never cash flow", () => {
    const { ds, bank } = world();
    ds.transactions.push(tx({ type: "adjustment", amountMinor: -50_00, date: "2026-03-01", accountId: bank.id }));
    expect(accountBalance(ds, bank)).toBe(9_950_00);
    expect(monthFlow(ds, "2026-03").expenseMinor).toBe(0);
  });

  test("net worth history starts from real data, and the emergency cushion needs expense history", () => {
    const { ds, bank, food } = world();
    expect(emergencyCushionMonths(ds, "2026-04-15").months).toBeNull();
    for (const m of ["2026-01", "2026-02", "2026-03"]) ds.transactions.push(tx({ type: "expense", amountMinor: 2_000_00, date: `${m}-10`, accountId: bank.id, categoryId: food.id }));
    const c = emergencyCushionMonths(ds, "2026-04-15");
    expect(c.liquidMinor).toBe(4_000_00);
    expect(c.months).toBeCloseTo(2);
    const series = netWorthSeries(ds, ["2026-01", "2026-02", "2026-03", "2026-04"], "2026-04-15");
    expect(series.map((s) => s.netWorthMinor)).toEqual([8_000_00, 6_000_00, 4_000_00, 4_000_00]);
  });
});

// ---------------------------------------------------------------- budgets
describe("budget", () => {
  test("unbudgeted spending and loan interest don't inflate a partial budget or the everyday pace", () => {
    const { ds, bank, food, interest } = world();
    ds.budgets.push({ id: id("b"), month: "2026-03-01", categoryId: food.id, amountMinor: 1_000_00 });
    ds.transactions.push(tx({ type: "expense", amountMinor: 500_00, date: "2026-03-02", accountId: bank.id, categoryId: food.id }));
    const pay = tx({ type: "liability_payment", amountMinor: 2_000_00, date: "2026-03-01", accountId: bank.id, categoryId: interest.id, liabilityId: "l" });
    ds.transactions.push(pay);
    ds.payments.push({ id: id("p"), liabilityId: "l", transactionId: pay.id, date: "2026-03-01", principalMinor: 1_700_00, interestMinor: 300_00 });
    const r = budgetReport(ds, "2026-03", "2026-03-10");
    expect(r.totalSpentMinor).toBe(800_00);
    expect(r.comparedSpentMinor).toBe(500_00);
    expect(r.unbudgetedSpentMinor).toBe(300_00);
    expect(r.totalLevel).toBe("ok");
    // pace from the 500 of everyday spending only; interest counted once, not extrapolated
    expect(r.forecast?.projectedMinor).toBe(800_00 + mulDiv(500_00, 21, 10));
  });

  test("alert levels at 70%, 90% and over", () => {
    expect(alertLevel(69_00, 100_00)).toBe("ok");
    expect(alertLevel(70_00, 100_00)).toBe("warn70");
    expect(alertLevel(90_00, 100_00)).toBe("warn90");
    expect(alertLevel(100_00, 100_00)).toBe("warn90");
    expect(alertLevel(100_01, 100_00)).toBe("over");
  });

  test("a month without budgets inherits the latest earlier month, and says so", () => {
    const { ds, food } = world();
    ds.budgets.push({ id: id("b"), month: "2026-01-01", categoryId: food.id, amountMinor: 2_000_00 }, { id: id("b"), month: "2026-01-01", categoryId: null, amountMinor: 9_000_00 });
    const eff = effectiveBudgets(ds, "2026-03");
    expect(eff.inherited).toBe(true);
    expect(eff.sourceMonth).toBe("2026-01");
    expect(eff.byCategory.get(food.id)).toBe(2_000_00);
    expect(eff.totalMinor).toBe(9_000_00);
    expect(effectiveBudgets(ds, "2025-12").sourceMonth).toBeNull();
  });

  test("report: utilisation, remaining, previous-month comparison and a labelled estimate", () => {
    const { ds, bank, food } = world();
    ds.budgets.push({ id: id("b"), month: "2026-03-01", categoryId: food.id, amountMinor: 2_000_00 });
    ds.transactions.push(
      tx({ type: "expense", amountMinor: 1_000_00, date: "2026-02-05", accountId: bank.id, categoryId: food.id }),
      tx({ type: "expense", amountMinor: 1_500_00, date: "2026-03-05", accountId: bank.id, categoryId: food.id }),
    );
    const r = budgetReport(ds, "2026-03", "2026-03-10");
    const line = r.lines[0];
    expect(line.spentMinor).toBe(1_500_00);
    expect(line.remainingMinor).toBe(500_00);
    expect(line.utilization).toBeCloseTo(0.75);
    expect(line.level).toBe("warn70");
    expect(line.prevSpentMinor).toBe(1_000_00); // Feb 1-10
    expect(line.changeVsPrev).toBeCloseTo(0.5);
    expect(r.forecast?.isEstimate).toBe(true);
    // 1,500 in 10 days → 21 more days at 150/day = 4,650
    expect(r.forecast?.projectedMinor).toBe(1_500_00 + mulDiv(1_500_00, 21, 10));
    expect(budgetReport(ds, "2026-02", "2026-03-10").forecast).toBeNull();
    // too early in the month: no projection from a day or two of data
    expect(budgetReport(ds, "2026-03", "2026-03-06").forecast?.projectedMinor).toBeNull();
    // the total compares only budgeted categories when no overall budget is set
    expect(r.comparesAll).toBe(false);
    expect(r.comparedSpentMinor).toBe(1_500_00);
  });

  test("recurring occurrences keep the 31st at month end (same as the SQL materializer)", () => {
    const r = { id: "r", type: "expense" as const, amountMinor: 1, accountId: "a", toAccountId: null, toAmountMinor: null, categoryId: null, subcategoryId: null, description: null, frequency: "monthly" as const, intervalCount: 1, startDate: "2026-01-31", nextDate: "2026-01-31", endDate: null, active: true, tags: [] };
    expect(occurrencesBetween(r, "2026-01-01", "2026-04-30")).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  });
});

// ---------------------------------------------------------------- goals
describe("goals", () => {
  test("manual goal: percent, remaining, planned pace and forecast", () => {
    const { ds } = world();
    const g = { id: "g", name: "קרן חירום", kind: "emergency_fund" as const, targetMinor: 30_000_00, currentMinor: 12_000_00, targetDate: "2027-06-30", monthlyContributionMinor: 1_500_00, status: "active" as const, linkedAccountId: null, linkedLiabilityId: null, notes: null, createdAt: "2026-01-01" };
    const p = goalProgress(ds, g, "2026-06-15");
    expect(p.percent).toBeCloseTo(0.4);
    expect(p.remainingMinor).toBe(18_000_00);
    expect(p.paceSource).toBe("planned");
    expect(p.forecastDate).toBe("2027-06");
    expect(p.onTrack).toBe(true);
    expect(p.requiredPerMonthMinor).toBe(1_500_00);
  });

  test("account-linked goal follows the real balance and measures pace from history", () => {
    const { ds, bank, savings } = world();
    for (const m of ["2026-02", "2026-03", "2026-04", "2026-05"]) ds.transactions.push(tx({ type: "transfer", amountMinor: 1_000_00, date: `${m}-01`, accountId: bank.id, toAccountId: savings.id, toAmountMinor: 1_000_00 }));
    const g = { id: "g", name: "חיסכון", kind: "savings" as const, targetMinor: 10_000_00, currentMinor: 0, targetDate: null, monthlyContributionMinor: null, status: "active" as const, linkedAccountId: savings.id, linkedLiabilityId: null, notes: null, createdAt: "2026-01-01" };
    const p = goalProgress(ds, g, "2026-05-20");
    expect(p.currentMinor).toBe(4_000_00);
    expect(p.paceSource).toBe("measured");
    expect(p.paceMinorPerMonth).toBe(1_000_00);
    expect(p.forecastDate).toBe("2026-11");
  });
});

// ---------------------------------------------------------------- insights
describe("insights", () => {
  test("no data, no insights", () => {
    const { ds } = world();
    expect(generateInsights(ds, "2026-06-15")).toEqual([]);
  });

  test("category increase vs the 3-month average, with its basis", () => {
    const { ds, bank, dining, salary } = world();
    for (const m of ["2026-03", "2026-04", "2026-05"]) {
      ds.transactions.push(tx({ type: "expense", amountMinor: 1_000_00, date: `${m}-10`, accountId: bank.id, categoryId: dining.id }));
      ds.transactions.push(tx({ type: "income", amountMinor: 10_000_00, date: `${m}-01`, accountId: bank.id, categoryId: salary.id }));
    }
    ds.transactions.push(tx({ type: "expense", amountMinor: 1_280_00, date: "2026-06-12", accountId: bank.id, categoryId: dining.id }));
    const ins = generateInsights(ds, "2026-06-15").find((i) => i.kind === "category_increase");
    expect(ins?.title).toContain("28%");
    expect(ins?.basis).toContain("3");
    expect(ins?.action).toBeTruthy();
  });

  test("budget exceeded and a falling savings rate are reported", () => {
    const { ds, bank, food, salary } = world();
    ds.budgets.push({ id: id("b"), month: "2026-06-01", categoryId: food.id, amountMinor: 1_000_00 });
    ds.transactions.push(tx({ type: "expense", amountMinor: 1_200_00, date: "2026-06-03", accountId: bank.id, categoryId: food.id }));
    for (const [m, exp] of [["2026-02", 5_000_00], ["2026-03", 5_000_00], ["2026-04", 5_000_00], ["2026-05", 9_000_00]] as const) {
      ds.transactions.push(tx({ type: "income", amountMinor: 10_000_00, date: `${m}-01`, accountId: bank.id, categoryId: salary.id }));
      ds.transactions.push(tx({ type: "expense", amountMinor: exp, date: `${m}-15`, accountId: bank.id, categoryId: food.id }));
    }
    const kinds = generateInsights(ds, "2026-06-10").map((i) => i.kind);
    expect(kinds).toContain("budget_exceeded");
    expect(kinds).toContain("savings_rate_drop");
  });
});

// ---------------------------------------------------------------- quick add
describe("quick entry", () => {
  const cats: Category[] = [cat("מסעדות ובתי קפה"), cat("מזון"), cat("משכורת", "income")];
  const cafe = cat("בתי קפה", "expense", { parentId: cats[0].id });
  cats.push(cafe);

  test("the pipe format from the spec", () => {
    const d = parseQuickEntry("הוצאה | 120 ₪ | מסעדות | היום", cats, "2026-06-15");
    expect(d).toMatchObject({ type: "expense", amountMinor: 120_00, currency: "ILS", date: "2026-06-15", categoryId: cats[0].id });
    expect(d.recognized).toEqual({ type: true, amount: true, category: true, date: true });
  });
  test("free text with a synonym and a relative date", () => {
    const d = parseQuickEntry("38.5 קפה אתמול", cats, "2026-06-15");
    expect(d).toMatchObject({ type: "expense", amountMinor: 38_50, date: "2026-06-14", categoryId: cafe.id });
  });
  test("an income category decides the type", () => {
    const d = parseQuickEntry("15000 משכורת 1/6", cats, "2026-06-15");
    expect(d).toMatchObject({ type: "income", amountMinor: 15_000_00, date: "2026-06-01" });
  });
  test("foreign currency and unknown text stay as description", () => {
    const d = parseQuickEntry("$45 airbnb", cats, "2026-06-15");
    expect(d).toMatchObject({ amountMinor: 45_00, currency: "USD", categoryId: null, description: "airbnb" });
  });
});

describe("periods", () => {
  test("presets and custom range", () => {
    expect(resolvePeriod("3m", "2026-06-15").months).toEqual(["2026-04", "2026-05", "2026-06"]);
    expect(resolvePeriod("12m", "2026-06-15").from).toBe("2025-07-01");
    expect(resolvePeriod("custom", "2026-06-15", { from: "2026-05-20", to: "2026-03-01" })).toMatchObject({ from: "2026-03-01", to: "2026-05-20" });
  });
});
