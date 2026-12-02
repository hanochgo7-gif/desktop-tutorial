// Runs the real Supabase migrations on PGlite (Postgres 17 in WASM) with a stub of Supabase's auth schema and
// roles, then exercises RLS, cross-user isolation and the server-side money rules as the `authenticated` role.
import { describe, test, expect, beforeAll } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { createHash } from "node:crypto";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const MIG = join(__dirname, "../../supabase/migrations");

async function setup() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  `);
  for (const f of readdirSync(MIG).sort()) await db.exec(readFileSync(join(MIG, f), "utf8"));
  await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@example.com'), ('${B}', 'b@example.com');`);
  return db;
}

type Row = Record<string, unknown>;
async function as(db: PGlite, uid: string | null, sql: string, params: unknown[] = [], role = "authenticated") {
  await db.exec(`begin; set local role ${role}; select set_config('request.jwt.claim.sub', '${uid ?? ""}', true);`);
  try {
    const r = await db.query<Row>(sql, params);
    await db.exec("commit");
    return r.rows;
  } catch (e) {
    await db.exec("rollback");
    throw e;
  }
}
const one = async (db: PGlite, uid: string, sql: string, params: unknown[] = []) => (await as(db, uid, sql, params))[0];
const num = (v: unknown) => Number(v);

async function account(db: PGlite, uid: string, name: string, currency = "ILS", opening = 0, type = "bank") {
  const r = await one(db, uid, `insert into accounts (name, type, currency, opening_balance_minor, opening_date) values ($1, $2, $3, $4, '2026-01-01') returning id`, [name, type, currency, opening]);
  return r.id as string;
}
const catId = async (db: PGlite, uid: string, name: string) => (await one(db, uid, `select id from categories where name = $1 and parent_id is null`, [name])).id as string;
const balance = async (db: PGlite, uid: string, acc: string, d = "2030-01-01") => num((await one(db, uid, `select account_balance($1, $2) as b`, [acc, d])).b);

let db: PGlite;
beforeAll(async () => { db = await setup(); }, 60_000);

describe("sign-up seed", () => {
  test("each new user gets a profile and default categories, including the system ones", async () => {
    const cats = await as(db, A, `select name, kind, system_key, parent_id from categories`);
    const top = cats.filter((c) => !c.parent_id).map((c) => c.name);
    for (const n of ["דיור", "מזון", "מסעדות ובתי קפה", "רכב ותחבורה", "קניות", "בריאות", "בילויים", "לימודים", "מנויים", "נסיעות", "ביטוחים", "הוצאות אחרות"]) {
      expect(top).toContain(n);
    }
    expect(cats.filter((c) => c.system_key).map((c) => c.system_key).sort()).toEqual(["interest", "other_expense", "other_income"]);
    const prof = await as(db, A, `select id, base_currency from profiles`);
    expect(prof).toEqual([{ id: A, base_currency: "ILS" }]);
  });

  test("system categories cannot be deleted or re-purposed", async () => {
    await expect(as(db, A, `delete from categories where system_key = 'interest'`)).rejects.toThrow(/קטגוריית מערכת/);
    await expect(as(db, A, `update categories set kind = 'income' where system_key = 'interest'`)).rejects.toThrow();
  });
});

describe("row level security (case 14: different users, separate data)", () => {
  test("users see only their own rows and cannot reach the other user's", async () => {
    const accA = await account(db, A, "עו\"ש A", "ILS", 100_00);
    await account(db, B, "עו\"ש B", "ILS", 999_00);
    const food = await catId(db, A, "מזון");
    await as(db, A, `insert into transactions (type, amount_minor, date, account_id, category_id) values ('expense', 5000, '2026-02-01', $1, $2)`, [accA, food]);

    expect((await as(db, B, `select * from accounts`)).map((r) => r.name)).toEqual(['עו"ש B']);
    expect(await as(db, B, `select * from transactions`)).toEqual([]);
    expect(await as(db, B, `select * from categories where user_id = $1`, [A])).toEqual([]);

    // B cannot attach a transaction to A's account, even knowing its id (composite FK + RLS)
    const foodB = await catId(db, B, "מזון");
    await expect(as(db, B, `insert into transactions (type, amount_minor, date, account_id, category_id) values ('expense', 1, '2026-02-01', $1, $2)`, [accA, foodB])).rejects.toThrow();
    // B cannot write rows owned by A
    await expect(as(db, B, `insert into accounts (user_id, name, type) values ($1, 'x', 'cash')`, [A])).rejects.toThrow(/row-level security/);
    const upd = await as(db, B, `update accounts set name = 'hacked' where id = $1 returning id`, [accA]);
    expect(upd).toEqual([]);
    const del = await as(db, B, `delete from transactions where account_id = $1 returning id`, [accA]);
    expect(del).toEqual([]);
    expect(await balance(db, A, accA)).toBe(100_00 - 50_00);
    // B's balance function call on A's account returns nothing
    expect((await one(db, B, `select account_balance($1) as b`, [accA])).b).toBeNull();
  });

  test("anonymous requests are refused", async () => {
    await expect(as(db, null, `select * from accounts`, [], "anon")).rejects.toThrow(/permission denied/);
    await expect(as(db, null, `select * from transactions`, [], "anon")).rejects.toThrow(/permission denied/);
    await expect(as(db, null, `select materialize_recurring()`, [], "anon")).rejects.toThrow(/permission denied/);
  });

  test("audit log is written by the database and readable only by its owner", async () => {
    const acc = await account(db, A, "לבדיקת יומן");
    await as(db, A, `update accounts set notes = 'שונה' where id = $1`, [acc]);
    await as(db, A, `delete from accounts where id = $1`, [acc]);
    const log = await as(db, A, `select action, table_name from audit_log where row_id = $1 order by id`, [acc]);
    expect(log).toEqual([{ action: "UPDATE", table_name: "accounts" }, { action: "DELETE", table_name: "accounts" }]);
    expect(await as(db, B, `select * from audit_log where row_id = $1`, [acc])).toEqual([]);
    await expect(as(db, A, `insert into audit_log (user_id, table_name, action) values ($1, 'x', 'DELETE')`, [A])).rejects.toThrow(/permission denied/);
  });
});

describe("money rules in the database", () => {
  test("transfer moves money between accounts and is not income or expense", async () => {
    const a1 = await account(db, A, "העברה-מקור", "ILS", 1000_00);
    const a2 = await account(db, A, "העברה-יעד", "ILS", 0, "savings");
    await as(db, A, `insert into transactions (type, amount_minor, date, account_id, to_account_id) values ('transfer', 300_00, '2026-03-01', $1, $2)`, [a1, a2]);
    expect(await balance(db, A, a1)).toBe(700_00);
    expect(await balance(db, A, a2)).toBe(300_00);
    await expect(as(db, A, `insert into transactions (type, amount_minor, date, account_id, to_account_id, to_amount_minor) values ('transfer', 100, '2026-03-01', $1, $2, 90)`, [a1, a2])).rejects.toThrow(/אותו מטבע/);
    await expect(as(db, A, `insert into transactions (type, amount_minor, date, account_id, to_account_id) values ('transfer', 100, '2026-03-01', $1, $1)`, [a1])).rejects.toThrow();
  });

  test("currency must match the account, and foreign currency needs a stored rate (case 8)", async () => {
    const usd = await account(db, A, "דולרי", "USD", 0);
    const travel = await catId(db, A, "נסיעות");
    await expect(as(db, A, `insert into transactions (type, amount_minor, currency, date, account_id, category_id) values ('expense', 100, 'ILS', '2026-04-01', $1, $2)`, [usd, travel])).rejects.toThrow(/מטבע/);
    await expect(as(db, A, `insert into transactions (type, amount_minor, date, account_id, category_id) values ('expense', 5000, '2026-04-10', $1, $2)`, [usd, travel])).rejects.toThrow(/אין שער המרה/);
    await as(db, A, `insert into exchange_rates (currency, rate_to_base, as_of) values ('USD', 3.7, '2026-04-01'), ('USD', 3.9, '2026-06-01')`);
    const t = await one(db, A, `insert into transactions (type, amount_minor, date, account_id, category_id) values ('expense', 5000, '2026-04-10', $1, $2) returning currency, fx_rate, amount_base_minor`, [usd, travel]);
    expect(t.currency).toBe("USD");
    expect(num(t.fx_rate)).toBe(3.7);
    expect(num(t.amount_base_minor)).toBe(18500); // $50 = 185 ₪, at the rate of the transaction's date
    // a later rate does not rewrite history
    const again = await one(db, A, `select amount_base_minor from transactions where account_id = $1`, [usd]);
    expect(num(again.amount_base_minor)).toBe(18500);
  });

  test("category kind must fit the transaction; subcategory given alone is normalised to its parent", async () => {
    const acc = await account(db, A, "קטגוריות");
    const salary = await catId(db, A, "משכורת");
    const sub = (await one(db, A, `select id, parent_id from categories where name = 'סופרמרקט'`));
    await expect(as(db, A, `insert into transactions (type, amount_minor, date, account_id, category_id) values ('expense', 100, '2026-04-01', $1, $2)`, [acc, salary])).rejects.toThrow(/לא מתאימה/);
    const t = await one(db, A, `insert into transactions (type, amount_minor, date, account_id, category_id) values ('expense', 100, '2026-04-01', $1, $2) returning category_id, subcategory_id`, [acc, sub.id]);
    expect(t).toEqual({ category_id: sub.parent_id, subcategory_id: sub.id });
  });

  test("compound types can only be written through their functions", async () => {
    const acc = await account(db, A, "ישיר");
    await expect(as(db, A, `insert into transactions (type, amount_minor, date, account_id) values ('adjustment', 100, '2026-04-01', $1)`, [acc])).rejects.toThrow(/פעולה הייעודית/);
  });

  test("loan payment: principal reduces the liability, interest is booked, deleting restores (case 6)", async () => {
    const acc = await account(db, A, "להלוואה", "ILS", 10_000_00);
    const loan = (await one(db, A, `insert into liabilities (name, type, original_amount_minor, current_balance_minor, monthly_payment_minor, next_payment_date)
      values ('הלוואת רכב', 'loan', 50_000_00, 40_000_00, 2_000_00, '2026-05-10') returning id`)).id as string;
    const tx = (await one(db, A, `select record_liability_payment($1, $2, 1_800_00, 200_00, '2026-05-10') as id`, [acc, loan])).id as string;
    const l = await one(db, A, `select current_balance_minor, next_payment_date from liabilities where id = $1`, [loan]);
    expect(num(l.current_balance_minor)).toBe(38_200_00);
    expect(String(l.next_payment_date)).toContain("2026");
    const t = await one(db, A, `select t.amount_minor, t.description, c.system_key from transactions t join categories c on c.id = t.category_id where t.id = $1`, [tx]);
    expect(num(t.amount_minor)).toBe(2_000_00);
    expect(t.description).toBe("תשלום הלוואת רכב");
    expect(t.system_key).toBe("interest");
    expect(await balance(db, A, acc)).toBe(8_000_00);
    await expect(as(db, A, `select record_liability_payment($1, $2, 99_000_00, 0, '2026-05-11')`, [acc, loan])).rejects.toThrow(/גבוה מיתרת/);
    await expect(as(db, A, `update transactions set amount_minor = 1 where id = $1`, [tx])).rejects.toThrow(/רק תיאור/);
    await as(db, A, `delete from transactions where id = $1`, [tx]);
    expect(num((await one(db, A, `select current_balance_minor from liabilities where id = $1`, [loan])).current_balance_minor)).toBe(40_000_00);
    expect(await as(db, A, `select * from liability_payments where liability_id = $1`, [loan])).toEqual([]);
  });

  test("asset purchase and sale move value and cost basis, not cash flow (cases 4, 5, 7)", async () => {
    const acc = await account(db, A, "ברוקר", "ILS", 100_000_00, "brokerage");
    const asset = (await one(db, A, `insert into assets (name, category, current_value_minor, value_updated_at) values ('קרן סל', 'etf', 0, null) returning id`)).id as string;
    const buy = (await one(db, A, `select record_asset_purchase($1, $2, 20_000_00, '2026-06-01') as id`, [acc, asset])).id as string;
    let a = await one(db, A, `select current_value_minor from assets where id = $1`, [asset]);
    expect(num(a.current_value_minor)).toBe(20_000_00);
    expect(await balance(db, A, acc)).toBe(80_000_00);
    // market move: value update via snapshot (case 7)
    await as(db, A, `insert into asset_snapshots (asset_id, as_of, value_minor) values ($1, '2026-07-01', 25_000_00)`, [asset]);
    a = await one(db, A, `select current_value_minor, value_updated_at from assets where id = $1`, [asset]);
    expect(num(a.current_value_minor)).toBe(25_000_00);
    expect(await balance(db, A, acc)).toBe(80_000_00); // value change is not cash
    // direct edits of the cached value are refused
    await expect(as(db, A, `update assets set current_value_minor = 1 where id = $1`, [asset])).rejects.toThrow(/עדכון שווי/);
    // sell 40% of value: cost of that share = 8,000; gain = 2,000
    const sale = await one(db, A, `select record_asset_sale($1, $2, 10_000_00, '2026-07-02') as id`, [acc, asset]);
    const st = await one(db, A, `select realized_gain_minor, asset_cost_delta_minor from transactions where id = $1`, [sale.id]);
    expect(num(st.realized_gain_minor)).toBe(2_000_00);
    expect(num(st.asset_cost_delta_minor)).toBe(-8_000_00);
    a = await one(db, A, `select current_value_minor from assets where id = $1`, [asset]);
    expect(num(a.current_value_minor)).toBe(15_000_00);
    expect(await balance(db, A, acc)).toBe(90_000_00);
    // the asset can't be deleted while transactions point at it
    await expect(as(db, A, `delete from assets where id = $1`, [asset])).rejects.toThrow();
    // deleting the sale restores the value from the remaining snapshots
    await as(db, A, `delete from transactions where id = $1`, [sale.id]);
    a = await one(db, A, `select current_value_minor from assets where id = $1`, [asset]);
    expect(num(a.current_value_minor)).toBe(25_000_00);
    expect(buy).toBeTruthy();
  });

  test("balance adjustment books the documented difference", async () => {
    const acc = await account(db, A, "התאמה", "ILS", 1_000_00);
    await as(db, A, `select record_balance_adjustment($1, 950_00, '2026-08-01', 'עמלה שלא נרשמה')`, [acc]);
    expect(await balance(db, A, acc)).toBe(950_00);
    const t = await one(db, A, `select amount_minor, notes from transactions where account_id = $1 and type = 'adjustment'`, [acc]);
    expect(num(t.amount_minor)).toBe(-50_00);
    expect(String(t.notes)).toContain("עמלה שלא נרשמה");
    await expect(as(db, A, `select record_balance_adjustment($1, 950_00, '2026-08-02')`, [acc])).rejects.toThrow(/כבר תואמת/);
  });

  test("recurring transactions materialize once per occurrence and keep the 31st at month end", async () => {
    const acc = await account(db, A, "קבועות");
    const rent = (await one(db, A, `select id from categories where name = 'דיור' and parent_id is null`)).id;
    await as(db, A, `insert into recurring_transactions (type, amount_minor, account_id, category_id, description, frequency, start_date, next_date)
      values ('expense', 4_000_00, $1, $2, 'שכירות', 'monthly', '2026-01-31', '2026-01-31')`, [acc, rent]);
    const n1 = num((await one(db, A, `select materialize_recurring('2026-04-15') as n`)).n);
    expect(n1).toBe(3);
    const n2 = num((await one(db, A, `select materialize_recurring('2026-04-15') as n`)).n);
    expect(n2).toBe(0);
    const dates = (await as(db, A, `select date::text as d from transactions where account_id = $1 order by date`, [acc])).map((r) => r.d);
    expect(dates).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
    // B's materialization does not touch A's schedules
    expect(num((await one(db, B, `select materialize_recurring('2027-01-01') as n`)).n)).toBe(0);
  });

  test("budgets: one row per category per month, month must be the 1st", async () => {
    const food = await catId(db, A, "מזון");
    await as(db, A, `insert into budgets (month, category_id, amount_minor) values ('2026-05-01', $1, 2000_00)`, [food]);
    await expect(as(db, A, `insert into budgets (month, category_id, amount_minor) values ('2026-05-01', $1, 1)`, [food])).rejects.toThrow(/duplicate/);
    await as(db, A, `insert into budgets (month, category_id, amount_minor) values ('2026-05-01', null, 9000_00)`);
    await expect(as(db, A, `insert into budgets (month, category_id, amount_minor) values ('2026-05-01', null, 1)`)).rejects.toThrow(/duplicate/);
    await expect(as(db, A, `insert into budgets (month, category_id, amount_minor) values ('2026-05-02', null, 1)`)).rejects.toThrow(/check/);
  });

  test("deleting a user removes all their data", async () => {
    const before = num((await db.query<Row>(`select count(*) as c from transactions where user_id = '${B}'`)).rows[0].c);
    await db.exec(`delete from auth.users where id = '${B}'`);
    expect(num((await db.query<Row>(`select count(*) as c from categories where user_id = '${B}'`)).rows[0].c)).toBe(0);
    expect(before).toBe(0);
  });
});

describe("SMS capture (ingest tokens)", () => {
  const hash = (t: string) => createHash("sha256").update(t, "utf8").digest("hex");
  const TOKEN_A = "vlt_" + "a".repeat(40);

  test("a valid token records a card expense for its owner only, once", async () => {
    const card = await account(db, A, "ויזה לאומי", "ILS", 0, "credit_card");
    await as(db, A, `insert into ingest_tokens (token_hash, account_id, label) values ($1, $2, 'אייפון')`, [hash(TOKEN_A), card]);
    // learn: a previous "WOLT" expense was categorised as restaurants
    const dining = (await one(db, A, `select id from categories where name = 'מסעדות ובתי קפה'`)).id;
    await as(db, A, `insert into transactions (type, amount_minor, date, account_id, category_id, description) values ('expense', 5000, '2026-11-01', $1, $2, 'WOLT')`, [card, dining]);

    const call = (raw: string, amount = 8990) => as(db, null,
      `select ingest_card_transaction($1, 'expense', $2, 'ILS', current_date, 'WOLT', $3) as r`, [TOKEN_A, amount, raw], "anon");
    const r1 = (await call("MAX: עסקה ב-WOLT בסך 89.90 ₪"))[0].r as Record<string, unknown>;
    expect(r1.status).toBe("created");
    expect(r1.category).toBe("מסעדות ובתי קפה");
    const r2 = (await call("MAX: עסקה ב-WOLT בסך 89.90 ₪"))[0].r as Record<string, unknown>;
    expect(r2.status).toBe("duplicate");
    const rows = await as(db, A, `select amount_minor, source, user_id from transactions where source = 'sms'`);
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(A);
    expect(await as(db, B, `select * from transactions where source = 'sms'`)).toEqual([]);
    expect(await as(db, B, `select * from ingest_tokens`)).toEqual([]);
  });

  test("a wrong or revoked token is refused, and anon cannot read tokens", async () => {
    await expect(as(db, null, `select ingest_card_transaction('vlt_${"z".repeat(40)}', 'expense', 100, 'ILS', current_date, 'x', 'y')`, [], "anon")).rejects.toThrow(/invalid token/);
    await expect(as(db, null, `select * from ingest_tokens`, [], "anon")).rejects.toThrow(/permission denied/);
    await as(db, A, `update ingest_tokens set revoked_at = now() where token_hash = $1`, [hash(TOKEN_A)]);
    await expect(as(db, null, `select ingest_card_transaction($1, 'expense', 100, 'ILS', current_date, 'x', 'new message')`, [TOKEN_A], "anon")).rejects.toThrow(/invalid token/);
  });

  test("tokens can only point at a shekel account; foreign charges need a rate", async () => {
    const usd = (await one(db, A, `select id from accounts where currency = 'USD' limit 1`)).id;
    await expect(as(db, A, `insert into ingest_tokens (token_hash, account_id) values ($1, $2)`, [hash("vlt_" + "u".repeat(40)), usd])).rejects.toThrow(/בשקלים/);
    const card = (await one(db, A, `select id from accounts where name = 'ויזה לאומי'`)).id;
    const t2 = "vlt_" + "b".repeat(40);
    await as(db, A, `insert into ingest_tokens (token_hash, account_id) values ($1, $2)`, [hash(t2), card]);
    await expect(as(db, null, `select ingest_card_transaction($1, 'expense', 1000, 'GBP', current_date, 'Harrods', 'gbp msg')`, [t2], "anon")).rejects.toThrow(/אין שער המרה/);
    const r = (await as(db, null, `select ingest_card_transaction($1, 'expense', 5000, 'USD', current_date, 'AMAZON', 'usd msg') as r`, [t2], "anon"))[0].r as Record<string, unknown>;
    expect(r.status).toBe("created");
    expect(Number(r.amount_minor)).toBe(19500); // $50 × 3.9 (latest USD rate on or before today)
  });
});
