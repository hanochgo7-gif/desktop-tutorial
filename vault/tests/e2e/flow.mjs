// End-to-end flow against a running app + Supabase (local stack: `npx supabase start`, then `npm run build && npm start`).
// Usage: BASE_URL=http://localhost:3000 SHOTS=dir node tests/e2e/flow.mjs
// Signs up two fresh users, drives every money flow through the real UI, checks the numbers and the isolation
// between users, and fails on any console error.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright"); // the pre-installed Playwright
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const stamp = Date.now();
const userA = { email: `a.${stamp}@vault.test`, password: "correct-horse-battery-1" };
const userB = { email: `b.${stamp}@vault.test`, password: "correct-horse-battery-2" };

const browser = await chromium.launch();
const errors = [];
let step = "start";

function track(page) {
  page.on("console", (m) => { if (m.type() === "error") errors.push(`[${step}] ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`[${step}] pageerror: ${e.message}`));
}
const log = (s) => { step = s; console.log("•", s); };
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(1800); await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); } };
const num = (s) => Number(String(s).replace(/[^\d.\-−]/g, "").replace("−", "-"));

async function signUp(page, u) {
  await page.goto(`${BASE}/signup`);
  await page.getByLabel("אימייל").fill(u.email);
  await page.getByLabel("סיסמה").fill(u.password);
  await page.getByRole("button", { name: "יצירת חשבון" }).click();
  await page.waitForURL(`${BASE}/`);
}

async function toast(page, text) {
  await page.getByText(text).first().waitFor({ timeout: 10_000 });
}

async function openTx(page) {
  await page.keyboard.press("n");
  await page.getByRole("dialog").getByText("תנועה חדשה").waitFor();
  return page.getByRole("dialog");
}

async function netWorth(page) {
  await page.goto(`${BASE}/`);
  const t = await page.locator("text=שווי נקי כולל").locator("xpath=following-sibling::p[1]").innerText();
  return num(t);
}

try {
  // ------------------------------------------------------------ user A
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: "dark" });
  const page = await ctx.newPage();
  track(page);

  log("sign up A");
  await signUp(page, userA);
  await page.getByRole("heading", { name: "נתחיל מהתמונה המלאה." }).waitFor();
  await shot(page, "01-onboarding");

  log("create bank account");
  await page.getByRole("link", { name: "יצירת חשבון" }).click();
  await page.getByRole("dialog").getByLabel("שם").fill("עו״ש לאומי");
  await page.getByRole("dialog").getByLabel("יתרת פתיחה").fill("10000");
  await page.getByRole("dialog").getByRole("button", { name: "שמירה" }).click();
  await toast(page, "החשבון נוסף");

  log("create savings account");
  await page.getByRole("button", { name: "חשבון חדש" }).click();
  await page.getByRole("dialog").getByLabel("שם").fill("פיקדון חיסכון");
  await page.getByRole("dialog").getByLabel("סוג").selectOption("savings");
  await page.getByRole("dialog").getByRole("button", { name: "שמירה" }).click();
  await toast(page, "החשבון נוסף");

  log("validation: empty amount is rejected");
  let dlg = await openTx(page);
  await dlg.getByRole("button", { name: "שמירה", exact: true }).click();
  await dlg.getByText("נא להזין סכום תקין").first().waitFor();
  await page.keyboard.press("Escape");

  log("quick add income (pipe format)");
  dlg = await openTx(page);
  await dlg.getByLabel("הזנה מהירה").fill("הכנסה | 15000 | משכורת | היום");
  await dlg.getByRole("button", { name: "זיהוי" }).click();
  await dlg.getByText("זוהה. בדקו ואשרו").waitFor();
  await dlg.getByRole("button", { name: "מילוי הטופס" }).click();
  assert.equal(await dlg.getByLabel(/^סכום/).inputValue(), "15000");
  await dlg.getByRole("button", { name: "שמירה", exact: true }).click();
  await toast(page, "התנועה נשמרה");

  log("quick add expense (free text)");
  dlg = await openTx(page);
  await dlg.getByLabel("הזנה מהירה").fill("120 מסעדות היום");
  await dlg.getByRole("button", { name: "זיהוי" }).click();
  await dlg.getByRole("button", { name: "מילוי הטופס" }).click();
  await dlg.getByLabel("תיאור").fill("ארוחת ערב");
  await shot(page, "02-quick-add");
  await dlg.getByRole("button", { name: "שמירה", exact: true }).click();
  await toast(page, "התנועה נשמרה");

  log("transfer to savings");
  dlg = await openTx(page);
  await dlg.getByRole("radio", { name: "העברה" }).click();
  await dlg.getByLabel(/^סכום/).fill("3000");
  await dlg.getByLabel("לחשבון").selectOption({ label: "פיקדון חיסכון" });
  await dlg.getByRole("button", { name: "שמירה", exact: true }).click();
  await toast(page, "התנועה נשמרה");

  log("refund on restaurants");
  dlg = await openTx(page);
  await dlg.getByRole("radio", { name: "החזר" }).click();
  await dlg.getByLabel(/^סכום/).fill("20");
  await dlg.getByLabel("קטגוריה").selectOption({ label: "מסעדות ובתי קפה (כללי)" });
  await dlg.getByRole("button", { name: "שמירה", exact: true }).click();
  await toast(page, "התנועה נשמרה");

  log("liability and payment");
  await page.goto(`${BASE}/liabilities`);
  await page.getByRole("button", { name: "התחייבות חדשה" }).click();
  dlg = page.getByRole("dialog");
  await dlg.getByLabel("שם").fill("הלוואת רכב");
  await dlg.getByLabel("סכום מקורי").fill("50000");
  await dlg.getByLabel("יתרה נוכחית").fill("20000");
  await dlg.getByLabel("ריבית שנתית (%)").fill("6");
  await dlg.getByLabel("תשלום חודשי").fill("2000");
  await dlg.getByRole("button", { name: "שמירה" }).click();
  await toast(page, "ההתחייבות נוספה");
  await page.getByRole("button", { name: "תשלום" }).click();
  dlg = page.getByRole("dialog");
  assert.equal(await dlg.getByLabel("ריבית").inputValue(), "100"); // 20,000 × 6% / 12
  await dlg.getByLabel("החזר קרן").fill("1800");
  await dlg.getByLabel("ריבית").fill("200");
  await dlg.getByRole("button", { name: "רישום תשלום" }).click();
  await toast(page, "התשלום נרשם");
  await page.getByText("18,200 ₪").first().waitFor();

  log("asset bought from the bank account");
  await page.goto(`${BASE}/assets`);
  await page.getByRole("button", { name: "נכס חדש" }).first().click();
  dlg = page.getByRole("dialog");
  await dlg.getByLabel("שם").fill("קרן סל S&P 500");
  await dlg.getByLabel("קטגוריה").selectOption("etf");
  await dlg.getByLabel("מקור").selectOption({ label: "רכישה עכשיו מעו״ש לאומי" });
  await dlg.getByLabel("סכום הרכישה").fill("5000");
  await dlg.getByRole("button", { name: "שמירה" }).click();
  await toast(page, "הרכישה נרשמה");

  log("asset value update");
  await page.getByRole("button", { name: "עדכון שווי" }).click();
  dlg = page.getByRole("dialog");
  await dlg.getByLabel(/^שווי/).fill("5400");
  await dlg.getByRole("button", { name: "שמירת שווי" }).click();
  await toast(page, "השווי עודכן");
  await page.getByText("+400 ₪").first().waitFor(); // gain vs cost 5,000
  await page.getByText("חשבון בנק · נזיל").first().waitFor(); // labels render in server components
  await shot(page, "05-assets");

  log("net worth after all flows");
  // bank 10,000 + 15,000 − 120 + 20 − 3,000 − 2,000 − 5,000 = 14,900; savings 3,000; ETF 5,400; loan 18,200
  assert.equal(await netWorth(page), 14_900 + 3_000 + 5_400 - 18_200);
  log("cash flow excludes transfer, asset purchase and principal");
  // income 15,000; expense 120 − 20 + 200 interest = 300
  const flowCard = page.locator("section[aria-label='תמונת מצב']");
  await flowCard.getByText("15,000 ₪").first().waitFor();
  await flowCard.getByText("300 ₪", { exact: true }).first().waitFor();
  await shot(page, "03-dashboard");

  log("data persists after reload");
  await page.reload();
  assert.equal(await netWorth(page), 5_100);

  log("budget alert");
  await page.goto(`${BASE}/budget`);
  await page.getByLabel("תקציב מסעדות ובתי קפה").fill("90");
  await page.getByRole("button", { name: "שמירת תקציב", exact: true }).click();
  await toast(page, "נשמרו 1 תקציבים");
  await page.goto(`${BASE}/insights`);
  await page.getByText("חריגה מתקציב מסעדות ובתי קפה").waitFor();
  await shot(page, "06-insights");
  await page.goto(`${BASE}/budget`);
  await shot(page, "04-budget");

  log("goal");
  await page.goto(`${BASE}/goals`);
  await page.getByRole("button", { name: "יעד חדש" }).click();
  dlg = page.getByRole("dialog");
  await dlg.getByLabel("שם היעד").fill("קרן חירום");
  await dlg.getByLabel("קישור לחשבון (לא חובה)").selectOption({ label: "פיקדון חיסכון" });
  await dlg.getByLabel("סכום היעד").fill("30000");
  await dlg.getByRole("button", { name: "שמירה" }).click();
  await toast(page, "היעד נוסף");
  await page.getByText("10%").first().waitFor(); // 3,000 of 30,000, from the linked account
  await page.goto(`${BASE}/transactions`);
  await page.getByText("תשלום הלוואת רכב").first().waitFor(); // compound transactions get a readable description
  await shot(page, "07-goals");

  log("delete a transaction restores the balance");
  await page.goto(`${BASE}/transactions?q=${encodeURIComponent("ארוחת ערב")}`);
  await page.getByRole("button", { name: "פעולות: ארוחת ערב" }).click();
  await page.getByRole("menuitem", { name: "מחיקה" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "מחיקה" }).click();
  await toast(page, "התנועה נמחקה");
  assert.equal(await netWorth(page), 5_100 + 120);

  log("duplicate a transaction");
  await page.goto(`${BASE}/transactions`);
  await shot(page, "08-transactions");
  const salaryRow = page.getByRole("button", { name: /פעולות: משכורת/ });
  await salaryRow.first().click();
  await page.getByRole("menuitem", { name: "שכפול" }).click();
  dlg = page.getByRole("dialog");
  assert.equal(await dlg.getByLabel(/^סכום/).inputValue(), "15000");
  await page.keyboard.press("Escape");

  log("CSV export");
  const csv = await page.request.get(`${BASE}/api/export/transactions`);
  assert.equal(csv.status(), 200);
  const body = await csv.text();
  assert.match(body, /משכורת/);
  assert.match(body, /העברה/);

  log("settings, rate and report");
  await page.goto(`${BASE}/settings`);
  await page.getByLabel("שער (₪ ליחידה)").fill("3.65");
  await page.getByRole("button", { name: "שמירת שער" }).click();
  await toast(page, "השער נשמר");
  await page.goto(`${BASE}/report?period=3m`);
  await page.getByText("דוח פיננסי מסכם").first().waitFor();

  log("light mode and mobile");
  const mctx = await browser.newContext({ storageState: await ctx.storageState(), viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, colorScheme: "light", isMobile: true, hasTouch: true });
  const m = await mctx.newPage();
  track(m);
  await m.addInitScript(() => localStorage.setItem("theme", "light"));
  await m.goto(`${BASE}/`);
  await m.getByText("שווי נקי כולל").waitFor();
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `horizontal overflow on mobile: ${overflow}px`);
  await shot(m, "09-mobile-light");
  await m.goto(`${BASE}/budget`);
  await shot(m, "10-mobile-budget");
  await mctx.close();

  log("sign out");
  await page.goto(`${BASE}/settings`);
  await page.getByRole("button", { name: "יציאה" }).first().click();
  await page.waitForURL(/\/login/);
  await ctx.close();

  // ------------------------------------------------------------ user B: isolation
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const pb = await ctxB.newPage();
  track(pb);
  log("sign up B and see nothing of A");
  await signUp(pb, userB);
  await pb.getByRole("heading", { name: "נתחיל מהתמונה המלאה." }).waitFor();
  await pb.goto(`${BASE}/transactions`);
  await pb.getByText("עוד אין תנועות").waitFor();
  const csvB = await (await pb.request.get(`${BASE}/api/export/transactions`)).text();
  assert.ok(!csvB.includes("משכורת"), "user B can see user A's data");
  await ctxB.close();

  log("signed-out access is redirected");
  const anon = await browser.newContext();
  const pa = await anon.newPage();
  await pa.goto(`${BASE}/accounts`);
  assert.match(pa.url(), /\/login\?next=%2Faccounts/);
  const ex = await pa.request.get(`${BASE}/api/export/backup`, { maxRedirects: 0 });
  assert.ok([307, 308].includes(ex.status()), `export without session returned ${ex.status()}`);
  await anon.close();

  const relevant = errors.filter((e) => !/favicon/.test(e));
  if (relevant.length) {
    console.error("Console errors:\n" + relevant.join("\n"));
    process.exitCode = 1;
  } else console.log("\n✓ all steps passed, no console errors");
} catch (e) {
  console.error(`✗ failed at step "${step}":`, e.message);
  if (errors.length) console.error("Console errors so far:\n" + errors.join("\n"));
  process.exitCode = 1;
} finally {
  await browser.close();
}
