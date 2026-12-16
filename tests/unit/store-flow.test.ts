import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Stripe from "stripe";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-test-"));
process.env.DATA_DIR = dir;
process.env.STRIPE_SECRET_KEY = "sk_test_unit_only"; // the gateway below is a mock; no network call is made
process.env.STRIPE_WEBHOOK_SECRET = "whsec_unit_test_secret";
delete process.env.ANTHROPIC_API_KEY;
delete process.env.AI_API_KEY;
const SECRET = process.env.STRIPE_WEBHOOK_SECRET;

// Imported after env is set.
const { getStore } = await import("@/lib/store");
const { runImport } = await import("@/lib/importer/run");
const { handleStripeEvent, setPaymentGateway, startCheckout } = await import("@/lib/payments");
const { processOrder } = await import("@/lib/report/run");
const { runJobs } = await import("@/lib/jobs");
const { mockGateway } = await import("./helpers");
const { assessReadiness } = await import("@/lib/readiness");

const csv = fs.readFileSync(path.resolve(__dirname, "../../public/samples/agency-sample.csv"), "utf8");
const xml = fs.readFileSync(path.resolve(__dirname, "../../public/samples/agency-sample.xml"), "utf8");

describe("agency import", () => {
  it("validates rows, merges by cadastral id only, flags possible duplicates", async () => {
    const run = await runImport({ sourceId: "agency-feed-pilot", fileName: "a.csv", text: csv, format: "csv", fullFeed: true });
    expect(run.created).toBe(4);
    expect(run.mergedBySecureMatch).toBe(1); // PILOT-003 has p01's cadastral id
    expect(run.possibleDuplicates).toBeGreaterThanOrEqual(1); // PILOT-004 ~ Младост 1 listings
    const rowsWithErrors = new Set(run.errors.filter((e) => e.row > 0).map((e) => e.row));
    expect([...rowsWithErrors].sort()).toEqual([6, 7]);
    expect(run.errors.find((e) => e.row === 6)!.message).toMatch(/https/);
    const store = await getStore();
    const p01 = await store.listListings(["p01"]);
    expect(p01).toHaveLength(3);
  });

  it("re-importing the same file creates nothing new", async () => {
    const store = await getStore();
    const before = (await store.listListings()).length;
    const run = await runImport({ sourceId: "agency-feed-pilot", fileName: "a.csv", text: csv, format: "csv", fullFeed: true });
    expect(run.created).toBe(0);
    expect(run.unchanged).toBe(4);
    expect((await store.listListings()).length).toBe(before);
    expect((await store.listDuplicates()).length).toBe((await store.listDuplicates()).length);
  });

  it("records price history and marks missing listings as removed (not sold)", async () => {
    const changed = csv.replace("PILOT-001,https://example.com/pilot/001,154000", "PILOT-001,https://example.com/pilot/001,149000")
      .split("\n").filter((l) => !l.startsWith("PILOT-002")).join("\n");
    const run = await runImport({ sourceId: "agency-feed-pilot", fileName: "b.csv", text: changed, format: "csv", fullFeed: true });
    expect(run.updated).toBe(1);
    expect(run.removed).toBe(1);
    const store = await getStore();
    const l1 = await store.findListing("agency-feed-pilot", "PILOT-001");
    expect(l1!.history.at(-1)).toMatchObject({ field: "priceEur", from: 154000, to: 149000 });
    const l2 = await store.findListing("agency-feed-pilot", "PILOT-002");
    expect(l2!.status).toBe("removed");
  });

  it("imports XML and refuses a disabled portal source", async () => {
    const run = await runImport({ sourceId: "agency-feed-pilot", fileName: "c.xml", text: xml, format: "xml", fullFeed: false });
    expect(run.created).toBe(2);
    const portal = await runImport({ sourceId: "portal-adapter", fileName: "p.csv", text: csv, format: "csv", fullFeed: false });
    expect(portal.created).toBe(0);
    expect(portal.errors[0].message).toMatch(/не е активиран/);
  });
});

describe("paid order → report (webhook idempotency, rule-based analysis without an AI key)", () => {
  let orderId = "";
  let paymentId = "";
  let sessionId = "";
  const owner = "11111111-1111-4111-8111-111111111111";
  const G = mockGateway();

  beforeAll(async () => {
    setPaymentGateway(G.gw);
    const store = await getStore();
    const property = (await store.getProperty("p01"))!;
    const needs = { mustHave: ["2 отделни спални"], niceToHave: [], notes: "", architectQuestion: "" };
    orderId = "ord_test1";
    const now = new Date().toISOString();
    await store.insertOrder({
      id: orderId, ownerId: owner, propertyId: "p01", status: "awaiting_payment", needs, cadastralId: property.cadastralId,
      declaredAreaNet: null, fileIds: [], readiness: assessReadiness({ property, files: [], needs, cadastralId: property.cadastralId, declaredAreaNet: null }),
      analysisAttempts: 0, createdAt: now, updatedAt: now,
    });
    const { payment } = await startCheckout((await store.getOrder(orderId))!, "basic");
    paymentId = payment.id;
    sessionId = payment.providerRef!;
  });

  const signed = (id: string, type = "checkout.session.completed") => {
    const payload = JSON.stringify({
      id, object: "event", type, livemode: false, api_version: "2025-01-01", created: 1,
      data: { object: { id: sessionId, object: "checkout.session", payment_status: "paid", amount_total: 1900, currency: "eur", metadata: { payment_id: paymentId, order_id: orderId } } },
    });
    const header = Stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET });
    return { payload, header };
  };

  it("rejects a bad signature", () => {
    const { payload } = signed("evt_bad");
    expect(() => Stripe.webhooks.constructEvent(payload, "t=1,v1=deadbeef", SECRET)).toThrow();
  });

  it("does not trust the event payload: paid in the payload, unpaid at the provider → ignored", async () => {
    const { payload, header } = signed("evt_payload_only");
    const res = await handleStripeEvent(Stripe.webhooks.constructEvent(payload, header, SECRET));
    expect(res).toMatchObject({ outcome: "ignored", reason: "not_paid" });
  });

  it("ignores amount mismatches", async () => {
    G.patch(sessionId, { paymentStatus: "paid", amountTotal: 100 });
    const { payload, header } = signed("evt_mismatch");
    const res = await handleStripeEvent(Stripe.webhooks.constructEvent(payload, header, SECRET));
    expect(res).toMatchObject({ outcome: "ignored", reason: "amount_mismatch" });
    G.patch(sessionId, { amountTotal: 1900 });
  });

  it("first event fulfils once; repeated and second events are no-ops; one job, one report", async () => {
    const e1 = signed("evt_1");
    const r1 = await handleStripeEvent(Stripe.webhooks.constructEvent(e1.payload, e1.header, SECRET));
    expect(r1.outcome).toBe("first");
    const r2 = await handleStripeEvent(Stripe.webhooks.constructEvent(e1.payload, e1.header, SECRET));
    expect(r2.outcome).toBe("duplicate_event");
    const e3 = signed("evt_2_async_succeeded", "checkout.session.async_payment_succeeded");
    const r3 = await handleStripeEvent(Stripe.webhooks.constructEvent(e3.payload, e3.header, SECRET));
    expect(r3.outcome).toBe("already_paid");

    const store = await getStore();
    expect((await store.listRows("jobs", { orderId })).filter((j) => (j.data as { kind: string }).kind === "analyze_order")).toHaveLength(1);
    await runJobs({ budgetMs: 5000 });
    expect((await store.getOrder(orderId))!.status).toBe("report_ready");
    expect(await processOrder(orderId)).toBe("exists");
    const counts = await store.countAnalytics();
    expect(counts.report_paid).toBe(1);
    const report = (await store.getReportByOrder(orderId))!;
    expect(report.generator).toBe("demo_rules"); // no AI key: labelled rule-based analysis
    expect(report.sections.architecture.some((f) => f.status === "discrepancy")).toBe(true); // 72 vs 68.4 m²
    expect(report.nextAction.title).toMatch(/оразмерен план/);
    expect(report.sections.ownership.every((f) => f.status === "not_verified")).toBe(true);
    expect(report.extras!.viewingQuestions.length).toBeGreaterThan(0);
  });

  it("a temporary analysis failure keeps the paid order and retry needs no new payment", async () => {
    const store = await getStore();
    const now = new Date().toISOString();
    const o = (await store.getOrder(orderId))!;
    await store.insertOrder({ ...o, id: "ord_test2", status: "awaiting_payment", paymentState: "none", analysisAttempts: 0, createdAt: now });
    const { payment } = await startCheckout((await store.getOrder("ord_test2"))!, "basic");
    G.pay(payment.providerRef!);
    await store.setFlag("fail_next_analysis", true);
    const { confirmFromSession } = await import("@/lib/payments");
    expect((await confirmFromSession(payment.providerRef!, "evt_test2", "checkout.session.completed")).outcome).toBe("first");
    await runJobs({ budgetMs: 5000 });
    expect((await store.getOrder("ord_test2"))!.status).toBe("analysis_failed");
    expect(await processOrder("ord_test2")).toBe("created");
    expect((await store.getOrder("ord_test2"))!.status).toBe("report_ready");
    expect((await store.listPayments("ord_test2")).filter((p) => p.status === "paid")).toHaveLength(1);
    expect((await store.getOrder("ord_test2"))!.analysisAttempts).toBe(2);
  });
});
