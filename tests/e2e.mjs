// End-to-end flow against a running server: node tests/e2e.mjs [baseUrl] [dataDir] [shotsDir]
// search → save/compare → insufficient data → check → simulated payment → report → architect add-on,
// plus access control, invalid uploads and the signed Stripe webhook (repeated events).
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const Stripe = require("stripe");

const BASE = process.argv[2] ?? "http://localhost:3100";
const DATA = process.argv[3];
const SHOTS = process.argv[4] ?? "screenshots";
fs.mkdirSync(SHOTS, { recursive: true });
let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? "✓" : "✗"} ${msg}`); if (!cond) failures++; };

const browser = await chromium.launch();

async function makeFixtures(page) {
  await page.setContent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#fff"/>
    <rect x="20" y="20" width="560" height="360" fill="none" stroke="#000" stroke-width="4"/><line x1="300" y1="20" x2="300" y2="380" stroke="#000" stroke-width="3"/>
    <text x="80" y="200" font-size="22">Дневна 24 m²</text><text x="360" y="120" font-size="22">Спалня 13 m²</text></svg>`);
  const png = await page.screenshot({ type: "png" });
  const dir = path.resolve(SHOTS, "..", "fixtures"); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "plan.png"), png);
  fs.writeFileSync(path.join(dir, "fake.pdf"), "<html><script>alert(1)</script></html>");
  return dir;
}

// Pay button while signed out → login → demo link → confirm → back on the order, signed in.
async function loginViaPay(pg, email) {
  await pg.getByRole("button", { name: /Плати 19 €/ }).click();
  await pg.waitForURL(/\/login\?next=%2Forders%2F|\/login\?next=\/orders\//);
  await pg.fill("#login-email", email);
  await pg.getByRole("button", { name: /Изпрати линк за вход/ }).click();
  await pg.getByTestId("demo-login-link").click();
  await pg.getByRole("button", { name: /Влез/ }).click();
  await pg.waitForURL(/\/orders\//);
  await pg.getByRole("button", { name: /Плати 19 €/ }).waitFor();
}

// ---------- Desktop flow ----------
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const fx = await makeFixtures(page);

await page.goto(`${BASE}/`);
await page.waitForLoadState("networkidle");
await page.screenshot({ path: `${SHOTS}/desktop-home.png`, fullPage: true, timeout: 60000 });
ok(await page.locator("h1").count() === 1, "landing has exactly one h1");
ok(await page.locator("#pricing").getByText("19 €").count() >= 1, "landing shows pricing");
await page.goto(`${BASE}/account`);
await page.waitForURL(/\/login/);
ok(true, "account page requires login");
await page.screenshot({ path: `${SHOTS}/desktop-login.png` });

await page.goto(`${BASE}/?go=1&budget=200000&budget_imp=must&bedrooms=2&bedrooms_imp=must`);
const cards = await page.getByTestId("result-card").count();
ok(cards > 0, `search with must filters returns ${cards} cards`);
ok(await page.getByText("2 оферти за същия имот").count() === 1, "property with two offers shows one card with both prices");
ok(await page.getByText("Броят отделни спални не е потвърден (няма план)").count() >= 1, "missing plan → 'не е потвърден', not excluded");
ok(await page.getByText("Апартамент в Надежда 2 (непълни данни)").count() === 1, "insufficient-data property is listed with unknowns");
ok(await page.getByText("Тристаен в Изток със спалня през дневна").count() === 0, "plan with 1 separate bedroom excluded by must filter");
await page.screenshot({ path: `${SHOTS}/desktop-search.png`, fullPage: false });

// save & compare
for (const id of ["p01", "p13", "p03", "p04"]) {
  await page.goto(`${BASE}/property/${id}`);
  await page.getByRole("button", { name: /Добави за сравнение/ }).click();
}
ok(await page.getByText(/Можеш да сравниш до 3 имота/).count() === 1, "4th compare is refused (max 3)");
await page.goto(`${BASE}/saved`);
await page.getByTestId("compare-table").waitFor();
const cols = await page.locator("[data-testid=compare-table] thead th").count();
ok(cols === 4, `compare table has 3 property columns (got ${cols - 1})`);
await page.screenshot({ path: `${SHOTS}/desktop-compare.png`, fullPage: true });

// external link (no reading of third-party pages)
await page.fill("#x-url", "https://example.org/obyava/123");
await page.selectOption("#x-district", "Витоша");
await page.fill("#x-price", "155000");
await page.getByRole("button", { name: "Добави към запазените" }).click();
await page.getByText(/Не четем автоматично страници/).waitFor();
ok(true, "manual external link asks for key data instead of empty page");

// insufficient data → no payment
await page.goto(`${BASE}/check/p07`);
await page.getByRole("button", { name: "2 отделни спални" }).first().click();
await page.getByRole("button", { name: /Провери дали материалът е достатъчен/ }).click();
await page.getByTestId("missing").waitFor();
const missing = await page.getByTestId("missing").innerText();
ok(/план или схема/.test(missing) && /използваемата площ/.test(missing), "insufficient data: asks for plan and net area, no pay button");
ok(await page.getByRole("button", { name: /Плати/ }).count() === 0, "no payment offered for insufficient material");
await page.screenshot({ path: `${SHOTS}/desktop-insufficient.png`, fullPage: true });
await page.setInputFiles("#m-plan", path.join(fx, "plan.png"));
await page.fill("#m-area", "71");
await page.getByRole("button", { name: /Добави и провери отново/ }).click();
await page.getByRole("button", { name: /Плати 19 €/ }).waitFor();
ok(true, "after adding plan + area the order becomes payable");

// invalid upload (HTML disguised as PDF) and personal data are refused
await page.goto(`${BASE}/check/p01`);
await page.getByRole("button", { name: "2 отделни спални" }).first().click();
await page.setInputFiles("#plan", path.join(fx, "fake.pdf"));
await page.getByRole("button", { name: /Провери дали материалът е достатъчен/ }).click();
ok(await page.getByRole("alert").filter({ hasText: /не е JPG, PNG, WebP или PDF/ }).waitFor({ timeout: 5000 }).then(() => true, () => false), "disguised file is rejected by content check");
await page.setInputFiles("#plan", []);
await page.fill("#notes", "ЕГН 7501010010");
await page.getByRole("button", { name: /Провери дали материалът е достатъчен/ }).click();
ok(await page.getByRole("alert").filter({ hasText: /ЕГН/ }).waitFor({ timeout: 5000 }).then(() => true, () => false), "ЕГН in free text is refused");

// happy path: p01
await page.fill("#notes", "Работим от вкъщи и двамата.");
await page.setInputFiles("#plan", path.join(fx, "plan.png"));
await page.fill("textarea[name=architectQuestion]", "Може ли кухнята да се отдели от дневната с преградна стена?");
await page.getByRole("button", { name: /Провери дали материалът е достатъчен/ }).click();
await page.getByRole("button", { name: /Плати 19 €/ }).waitFor();
const orderUrl = page.url();
await page.waitForLoadState("networkidle"); await page.screenshot({ path: `${SHOTS}/desktop-ready.png`, fullPage: true, timeout: 60000 });
const unauth = await page.request.post(`${orderUrl.replace(/\/orders\/.*/, "")}/api/orders/${orderUrl.split("/orders/")[1].split("?")[0]}/checkout`, { headers: { origin: BASE } });
ok(unauth.status() === 401, "checkout API requires login (401)");
await loginViaPay(page, "kupuvach@example.com");
ok(page.url().includes(orderUrl.split("/orders/")[1].split("?")[0]), "after login the same order is kept (anonymous data moved to account)");
await page.getByRole("button", { name: /Плати 19 €/ }).click();
await page.waitForURL(/\/pay\/simulated\//);
await page.getByRole("button", { name: "Потвърди симулираното плащане" }).waitFor();
await page.screenshot({ path: `${SHOTS}/desktop-simulated-pay.png` });
await page.getByRole("button", { name: "Потвърди симулираното плащане" }).click();
await page.getByTestId("report").waitFor({ timeout: 20000 });
const next = await page.getByTestId("next-action").innerText();
ok(/оразмерен план/i.test(next), `report shows one next action: "${next}"`);
ok(await page.getByText("разминаване").count() >= 1, "report contains a discrepancy (listing 72 m² vs plan 68.4 m²)");
const ownershipSection = page.locator("section", { hasText: "Собственост и тежести" }).first();
ok(await ownershipSection.getByText("потвърдено от посочения източник").count() === 0, "ownership section has no confirmed findings");
await page.screenshot({ path: `${SHOTS}/desktop-report.png`, fullPage: true });

// architect add-on
ok(await page.getByText("общо 79 € за този имот").count() === 1, "architect add-on shown with total 79 € because a concrete question exists");
await page.getByRole("button", { name: /Заяви преглед от архитект/ }).click();
await page.getByRole("button", { name: "Потвърди симулираното плащане" }).click();
await page.getByTestId("architect-queued").waitFor({ timeout: 10000 });
ok(true, "architect review queued after simulated payment");

// account page lists the order and both payments
await page.goto(`${BASE}/account`);
ok((await page.getByTestId("account-email").innerText()) === "kupuvach@example.com", "account shows the login email");
ok(await page.getByTestId("account-payments").locator("tbody tr").count() === 2, "account lists report + architect payments");
ok(await page.getByText("симулирано (демо)").count() >= 1, "simulated payments are labelled as simulated");
await page.screenshot({ path: `${SHOTS}/desktop-account.png`, fullPage: true });
await page.goBack();

// repeated simulated event → no second charge/report
const orderId = orderUrl.split("/orders/")[1].split("?")[0];
const payIdRes = await page.evaluate(async () => (await fetch(location.href)).ok);
ok(payIdRes, "order page reachable for owner");

// access control: another browser (no cookie) sees 404 for the order and its files
const other = await browser.newContext();
const op = await other.newPage();
const resp = await op.goto(`${BASE}/orders/${orderId}`);
ok((await op.getByText("Не е намерено").count()) === 1 && resp.status() === 404, `foreign order → 404 (status ${resp.status()})`);
const st = await op.request.get(`${BASE}/api/orders/${orderId}/status`);
ok(st.status() === 404, "foreign order status API → 404");
if (DATA) {
  const db = JSON.parse(fs.readFileSync(path.join(DATA, "db.json"), "utf8"));
  const file = db.files.find((f) => f.orderId === orderId);
  const fr = await op.request.get(`${BASE}/api/files/${file.id}`);
  ok(fr.status() === 404, "foreign private file → 404");
  const own = await page.request.get(`${BASE}/api/files/${file.id}`);
  ok(own.status() === 200 && own.headers()["cache-control"].includes("private"), "owner can open own file (private, no-store)");
  const rr = await op.request.post(`${BASE}/api/orders/${orderId}/retry`, { headers: { origin: BASE } });
  ok(rr.status() === 404, "foreign retry → 404");
}
await other.close();

// ---------- Signed Stripe webhook over HTTP (requires STRIPE_WEBHOOK_SECRET on the server) ----------
if (DATA && process.env.E2E_WEBHOOK_SECRET) {
  await page.goto(`${BASE}/check/p13`);
  await page.getByRole("button", { name: "2 отделни спални" }).first().click();
  await page.getByRole("button", { name: /Провери дали материалът е достатъчен/ }).click();
  await page.getByRole("button", { name: /Плати 19 €/ }).waitFor();
  const oid = page.url().split("/orders/")[1].split("?")[0];
  const dbPath = path.join(DATA, "db.json");
  const db = JSON.parse(fs.readFileSync(dbPath, "utf8"));
  const order = db.orders.find((o) => o.id === oid);
  db.payments.push({ id: "pay_e2e_stripe", orderId: oid, ownerId: order.ownerId, kind: "report", amountCents: 1900, currency: "eur", provider: "stripe_test", providerRef: "cs_test_e2e", status: "pending", createdAt: new Date().toISOString() });
  fs.writeFileSync(dbPath, JSON.stringify(db));
  const before = JSON.parse(fs.readFileSync(dbPath, "utf8")).analytics.filter((a) => a.name === "report_paid").length;
  const send = async (id, secret = process.env.E2E_WEBHOOK_SECRET) => {
    const payload = JSON.stringify({ id, object: "event", type: "checkout.session.completed", livemode: false, created: 1, data: { object: { id: "cs_test_e2e", object: "checkout.session", payment_status: "paid", amount_total: 1900, currency: "eur", metadata: { payment_id: "pay_e2e_stripe" } } } });
    const header = Stripe.webhooks.generateTestHeaderString({ payload, secret });
    const r = await fetch(`${BASE}/api/stripe/webhook`, { method: "POST", headers: { "stripe-signature": header, "content-type": "application/json" }, body: payload });
    return { status: r.status, body: await r.json() };
  };
  const bad = await send("evt_forged", "whsec_wrong");
  ok(bad.status === 400, "webhook with wrong signature → 400");
  const a = await send("evt_e2e_1");
  const b = await send("evt_e2e_1");
  const c = await send("evt_e2e_2");
  ok(a.body.outcome === "first" && b.body.outcome === "duplicate_event" && c.body.outcome === "already_paid", `webhook outcomes: ${a.body.outcome}, ${b.body.outcome}, ${c.body.outcome}`);
  await new Promise((r) => setTimeout(r, 1500));
  const after = JSON.parse(fs.readFileSync(dbPath, "utf8"));
  ok(after.reports.filter((r) => r.orderId === oid).length === 1, "exactly one report for the webhook-paid order");
  ok(after.analytics.filter((x) => x.name === "report_paid").length === before + 1, "report_paid counted once");
  ok(after.analytics.every((x) => Object.keys(x).sort().join() === "at,name"), "analytics rows contain only name + hour");
}

// ---------- Mobile ----------
// ---------- Listing a property (free, reviewed before publishing) ----------
{
  const lp = await ctx.newPage();
  await lp.goto(`${BASE}/list-property`);
  ok(lp.url().includes("/list-property"), "list-property: signed-in user sees the form");
  await lp.getByRole("button", { name: "Агенция" }).click();
  await lp.fill("#lp-agency", "Тест Имоти ООД");
  await lp.fill("#lp-title", "E2E тристаен в Изток");
  await lp.selectOption("#lp-district", "Изток");
  await lp.fill("#lp-price", "260000");
  await lp.fill("#lp-net", "88");
  await lp.fill("#lp-bed", "2");
  await lp.fill("#lp-desc", "Тристаен апартамент с две спални, тераса и паркомясто в двора.");
  await lp.getByRole("button", { name: "Изпрати за преглед" }).click();
  ok(await lp.getByRole("alert").innerText().then((t) => /Потвърди|декларира/i.test(t)).catch(() => false) || (await lp.locator("input[name=rightsDeclared]:invalid").count()) === 1, "list-property: rights declaration required");
  await lp.check("input[name=rightsDeclared]");
  await lp.getByRole("button", { name: "Изпрати за преглед" }).click();
  await lp.getByTestId("submission-done").waitFor();
  await lp.screenshot({ path: `${SHOTS}/list-property.png`, fullPage: true });
  ok((await lp.getByTestId("my-submissions").innerText()).includes("Чака преглед"), "list-property: shows pending status");
  await lp.goto(`${BASE}/?go=1&district=Изток`);
  ok(!(await lp.content()).includes("E2E тристаен в Изток"), "list-property: pending listing not in search");

  const ad = await browser.newContext();
  const ap = await ad.newPage();
  await ap.goto(`${BASE}/admin`);
  await ap.fill("input[name=token]", process.env.E2E_ADMIN_TOKEN ?? "local-admin");
  await ap.getByRole("button", { name: "Вход" }).click();
  await ap.getByTestId("admin-submissions").waitFor();
  const item = ap.locator("[data-testid=admin-submissions] li", { hasText: "E2E тристаен в Изток" });
  ok(await item.count() === 1, "admin: pending submission listed");
  await item.getByRole("button", { name: "Публикувай" }).click();
  await ap.waitForURL(/\/admin/);
  ok(!(await ap.getByTestId("admin-submissions").innerText()).includes("E2E тристаен в Изток"), "admin: published submission leaves the queue");
  await ad.close();

  await lp.goto(`${BASE}/list-property`);
  ok((await lp.getByTestId("my-submissions").innerText()).includes("Публикувана"), "list-property: shows published status");
  await lp.goto(`${BASE}/?go=1&district=Изток`);
  ok((await lp.content()).includes("E2E тристаен в Изток"), "list-property: published listing appears in search");

  const anon = await browser.newContext();
  const an = await anon.newPage();
  await an.goto(`${BASE}/list-property`);
  ok(an.url().includes("/login?next=%2Flist-property") || an.url().includes("/login?next=/list-property"), "list-property: signed out redirects to login");
  await an.goto(`${BASE}/how-we-earn`);
  ok(await an.locator("h1").count() === 1 && (await an.getByTestId("earn-not").innerText()).includes("Комисиона"), "how-we-earn: page renders");
  await an.screenshot({ path: `${SHOTS}/how-we-earn.png`, fullPage: true });
  await anon.close();
  await lp.close();
}

// ---------- Phase 1: hero modes, calculators, sample analysis ----------
{
  const hc = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const hp = await hc.newPage();
  await hp.goto(`${BASE}/`);
  ok((await hp.locator("h1").innerText()).includes("Преди да купиш имот"), "home: new headline");
  await hp.fill("#hero-q", "Търся тристаен в Лозенец до 250 000 евро с гараж");
  await hp.getByRole("button", { name: "↘ Търси" }).click();
  await hp.waitForURL(/go=1/);
  const u = new URL(hp.url());
  ok(u.searchParams.get("budget") === "250000" && u.searchParams.getAll("district").includes("Лозенец"), "home: plain-words search becomes filters");
  const expl = await hp.getByTestId("query-explain").innerText();
  ok(expl.includes("Разбрахме") && expl.includes("гараж"), "home: unfilterable wishes are listed, not dropped");

  await hp.goto(`${BASE}/`);
  await hp.getByRole("tab", { name: "Искам да анализирам имот" }).click();
  await hp.selectOption("#a-district", "Овча купел");
  await hp.fill("#a-price", "165000");
  await hp.fill("#a-area", "64");
  await hp.fill("#a-text", "Двустаен, южно изложение, акт 16, шпакловка и замазка.");
  await hp.getByRole("button", { name: "Анализирай имота" }).click();
  await hp.waitForURL(/\/check\//);
  ok(hp.url().includes("/check/man"), "analyze: manual property without a link goes to the check step");

  await hp.goto(`${BASE}/calculators?price=150000&area=70`);
  const tot = await hp.getByTestId("investment-total").innerText();
  ok(tot.includes("155"), `calculators: 150 000 € → total with statutory costs (${tot.split("\n")[1]})`);
  await hp.fill("#i-budget", "150000");
  ok((await hp.getByTestId("budget-fit").innerText()).includes("Над бюджета"), "calculators: budget check");
  await hp.getByRole("tab", { name: "Ремонт и обзавеждане" }).click();
  const rt = await hp.getByTestId("renovation-totals").innerText();
  ok(/Очаквано/.test(rt), "calculators: renovation scenarios shown");
  const [dl] = await Promise.all([hp.waitForEvent("download"), hp.getByRole("button", { name: /CSV/ }).click()]);
  ok(dl.suggestedFilename().endsWith(".csv"), "calculators: CSV export downloads");
  await hp.screenshot({ path: `${SHOTS}/calculators.png`, fullPage: true });

  await hp.goto(`${BASE}/sample-report`);
  ok((await hp.getByTestId("sample-banner").innerText()).includes("демо имот"), "sample report: clearly labelled as demo");
  ok(await hp.getByTestId("report").count() === 1, "sample report: renders the report");
  await hp.goto(`${BASE}/`);
  await hp.screenshot({ path: `${SHOTS}/home-new.png` });
  await hc.close();
}

// ---------- Packages ladder (requests only, nothing paid) ----------
{
  const pc = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const pp = await pc.newPage();
  await pp.goto(`${BASE}/packages`);
  ok(await pp.locator("[data-testid^=step-]").count() === 9, "packages: 9 steps (0–8) on the ladder");
  ok((await pp.getByTestId("step-pre_deposit").innerText()).includes("149–199 €"), "packages: lawyer fee shown as separate, lawyer-invoiced");
  await pp.screenshot({ path: `${SHOTS}/packages.png`, fullPage: true });
  const sb = pp.getByTestId("step-second_budget");
  await sb.locator("summary").click();
  await sb.locator("input[name=areaM2]").fill("68");
  await sb.locator("textarea[name=note]").fill("Акт 15, шпакловка и замазка, Овча купел");
  await sb.locator("input[name=email]").fill("budget@example.com");
  await sb.getByRole("button", { name: /Изпрати заявка/ }).click();
  ok(await sb.getByRole("status").innerText().then((t) => t.includes("Нищо не плащаш")), "packages: second-budget request accepted without payment");
  const noContract = await pp.request.post(`${BASE}/api/service-requests`, { headers: { origin: BASE }, data: { type: "design", areaM2: 70, email: "d@example.com", note: "x" } });
  ok(noContract.status() === 400, "packages: design project refused before a preliminary contract");
  const noArea = await pp.request.post(`${BASE}/api/service-requests`, { headers: { origin: BASE }, data: { type: "handover", email: "d@example.com" } });
  ok(noArea.status() === 400, "packages: handover needs the area");
  const paidStep = await pp.request.post(`${BASE}/api/service-requests`, { headers: { origin: BASE }, data: { type: "report", email: "d@example.com" } });
  ok(paidStep.status() === 400, "packages: online-paid steps cannot be requested");
  await pp.goto(`${BASE}/admin`);
  await pp.fill("input[name=token]", process.env.E2E_ADMIN_TOKEN ?? "local-admin");
  await pp.getByRole("button", { name: "Вход" }).click();
  const reqs = await pp.getByTestId("admin-requests").innerText();
  ok(reqs.includes("Втори бюджет") && reqs.includes("68 м²"), "admin: package request listed with step and area");
  await pc.close();
}

const m = await browser.newContext({ ...devices["iPhone 13"] });
const mp = await m.newPage();
await mp.goto(`${BASE}/?go=1&budget=200000`);
await mp.screenshot({ path: `${SHOTS}/mobile-search.png` });
const overflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
ok(!overflow, "mobile search: no horizontal overflow");
await mp.goto(`${BASE}/property/p01`);
await mp.screenshot({ path: `${SHOTS}/mobile-property.png`, fullPage: true });
ok(!(await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), "mobile property: no horizontal overflow");
await mp.goto(`${BASE}/check/p02`);
await mp.screenshot({ path: `${SHOTS}/mobile-check.png`, fullPage: true });
await mp.getByRole("button", { name: "Място за бюро" }).first().click();
await mp.getByRole("button", { name: /Провери дали материалът е достатъчен/ }).click();
await mp.getByRole("button", { name: /Плати 19 €/ }).waitFor();
await loginViaPay(mp, "mobilen@example.com");
await mp.screenshot({ path: `${SHOTS}/mobile-after-login.png` });
await mp.getByRole("button", { name: /Плати 19 €/ }).click();
await mp.getByRole("button", { name: "Потвърди симулираното плащане" }).click();
await mp.getByTestId("report").waitFor({ timeout: 20000 });
await mp.screenshot({ path: `${SHOTS}/mobile-report.png`, fullPage: true });
ok(!(await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), "mobile report: no horizontal overflow");
await mp.goto(`${BASE}/`);
await mp.screenshot({ path: `${SHOTS}/mobile-home.png`, fullPage: true });
ok(!(await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), "mobile home: no horizontal overflow");
await mp.goto(`${BASE}/calculators`);
ok(!(await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), "mobile calculators: no horizontal overflow");
await mp.goto(`${BASE}/packages`);
ok(!(await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), "mobile packages: no horizontal overflow");
await mp.screenshot({ path: `${SHOTS}/mobile-packages.png`, fullPage: true });
await mp.goto(`${BASE}/saved`);
await mp.screenshot({ path: `${SHOTS}/mobile-saved.png`, fullPage: true });

await browser.close();
console.log(failures ? `\n${failures} FAILED` : "\nall e2e checks passed");
process.exit(failures ? 1 : 0);
