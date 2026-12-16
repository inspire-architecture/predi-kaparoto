import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Stripe from "stripe";
import { PDFDict, PDFDocument, PDFName, PDFStream } from "pdf-lib";
import { cookieStore, jar, mockAi, mockGateway, stripeEvent, type Order, type PackageId } from "./helpers";

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "pk-backend-"));
process.env.STRIPE_SECRET_KEY = "sk_test_unit_only";      // the mock gateway is injected; no network call is made
process.env.STRIPE_WEBHOOK_SECRET = "whsec_unit_only";
delete process.env.ANTHROPIC_API_KEY;
delete process.env.AI_API_KEY;
delete process.env.GHL_TOKEN;
delete process.env.RESEND_API_KEY;

const { getStore } = await import("@/lib/store");
const { assessReadiness } = await import("@/lib/readiness");
const pay = await import("@/lib/payments");
const { runJobs, MAX_JOB_ATTEMPTS } = await import("@/lib/jobs");
const { processOrder } = await import("@/lib/report/run");
const ai = await import("@/lib/ai/gateway");
const { demoAnalyze } = await import("@/lib/report/demo");
const { signIn } = await import("@/lib/auth");
const { recordConsent, currentConsent } = await import("@/lib/consent");
const { MockGhl, GhlError, setGhlClient } = await import("@/lib/crm/ghl");
const { syncOutboxRow, MAX_CRM_ATTEMPTS, reconcileCrm } = await import("@/lib/crm/sync");
const { reviewAction, ExpertError } = await import("@/lib/expert");
const { renderReportPdf } = await import("@/lib/report/pdf");
const { getOwnedOrder, canReadOrderAs } = await import("@/lib/access");
const { checkConfig, salesBlockers } = await import("@/lib/configCheck");
const { CATALOG } = await import("@/lib/catalog");

const G = mockGateway();
const AI = mockAi((i) => demoAnalyze(i.property, [], i.files, i.needs, i.catalog, null));
let ghl = new MockGhl();
let seq = 0;

async function newOrder(ownerId: string, o: Partial<Order> = {}): Promise<Order> {
  const store = await getStore();
  const property = (await store.getProperty("p01"))!;
  const needs = { mustHave: ["2 отделни спални"], niceToHave: [], notes: "", architectQuestion: "" };
  const now = new Date().toISOString();
  const order: Order = {
    id: `ord_t${++seq}`, ownerId, propertyId: "p01", status: "awaiting_payment", needs, cadastralId: property.cadastralId, declaredAreaNet: null, fileIds: [],
    readiness: assessReadiness({ property, files: [], needs, cadastralId: property.cadastralId, declaredAreaNet: null }),
    analysisAttempts: 0, createdAt: now, updatedAt: now, context: { purpose: "home", totalBudgetEur: 250000, renovation: null }, paymentState: "none", inputVersion: 1, ...o,
  };
  await store.insertOrder(order);
  return order;
}
const fresh = async (id: string) => (await (await getStore()).getOrder(id))!;
const sessionOf = async (orderId: string) => (await (await getStore()).listPayments(orderId)).find((p) => p.status === "pending" || p.status === "paid")!.providerRef!;

/** Checkout + provider says paid + one confirmed event. */
async function payFor(order: Order, pkg: PackageId = "basic", eventId = `evt_${order.id}`) {
  const { payment } = await pay.startCheckout(await fresh(order.id), pkg, "buyer@example.com");
  G.pay(payment.providerRef!);
  const res = await pay.confirmFromSession(payment.providerRef!, eventId, "checkout.session.completed");
  return { payment, res };
}
const jobsOf = async (kind: string, orderId?: string) => (await (await getStore()).listRows("jobs", orderId ? { orderId } : {})).filter((j) => (j.data as { kind: string }).kind === kind);
/** Park every unfinished job so one test's leftovers never run in the next. */
async function parkJobs() {
  const store = await getStore();
  for (const j of await store.listRows("jobs")) if (j.status === "queued" || j.status === "running") await store.updateRow("jobs", { ...j, status: "done" });
}
/** Make jobs waiting on a backoff due now. */
async function forceDue() {
  const store = await getStore();
  for (const j of await store.listRows("jobs", { status: "queued" })) await store.updateRow("jobs", { ...j, data: { ...j.data, runAfter: new Date(Date.now() - 1000).toISOString() } });
}
async function register(email: string, signup = { terms: true, emailOptIn: false, smsOptIn: false } as { terms: boolean; emailOptIn: boolean; smsOptIn: boolean; phone?: string }) {
  jar.clear(); // a new browser
  return (await signIn(email, "email", signup))!;
}

beforeAll(async () => {
  await getStore();
  pay.setPaymentGateway(G.gw);
  ai.setAiProvider(AI.provider);
});
beforeEach(async () => {
  await parkJobs();
  ai.resetAiCallCount();
  AI.state.calls = 0;
  AI.state.mode = "ok";
  ghl = new MockGhl();
  setGhlClient(ghl);
  delete process.env.PREMIUM_AVAILABLE;
  jar.clear();
});

describe("1. nothing unpaid ever reaches a paid provider", () => {
  it("100 unpaid drafts, direct attempts, forged and mismatched events → 0 AI calls, 0 analysis jobs", async () => {
    const store = await getStore();
    const orders: Order[] = [];
    for (let i = 0; i < 100; i++) orders.push(await newOrder(`anon-${i}`, i % 2 ? { status: "draft" } : {}));
    // some of them get as far as an unpaid checkout session
    const withSession: Order[] = [];
    for (const o of orders.filter((x) => x.status === "awaiting_payment").slice(0, 5)) { await pay.startCheckout(o, "basic"); withSession.push(o); }

    // direct attempts to run the work
    for (const o of orders) expect(await processOrder(o.id)).toBe("not_paid");
    expect((await runJobs({ budgetMs: 2000 })).ran).toBe(0);

    // a forged "success": unknown session, and a forged event id for a real but unpaid session
    expect((await pay.confirmFromSession("cs_forged", "evt_forged_1", "checkout.session.completed")).outcome).toBe("ignored");
    const s0 = await sessionOf(withSession[0].id);
    expect(await pay.confirmFromSession(s0, "evt_forged_2", "checkout.session.completed")).toMatchObject({ outcome: "ignored", reason: "not_paid" });
    expect((await pay.handleStripeEvent(stripeEvent("checkout.session.completed", { id: s0, payment_status: "paid", amount_total: 1900, currency: "eur" }, "evt_forged_3"))).outcome).toBe("ignored"); // payload says paid, provider says not

    // provider says paid, but the amount / currency / order / mode do not match ours
    const s1 = await sessionOf(withSession[1].id);
    G.patch(s1, { paymentStatus: "paid", amountTotal: 100 });
    expect(await pay.confirmFromSession(s1, "evt_amount", "checkout.session.completed")).toMatchObject({ outcome: "ignored", reason: "amount_mismatch" });
    const s2 = await sessionOf(withSession[2].id);
    G.patch(s2, { paymentStatus: "paid", orderId: withSession[3].id });
    expect(await pay.confirmFromSession(s2, "evt_order", "checkout.session.completed")).toMatchObject({ outcome: "ignored", reason: "order_mismatch" });
    const s3 = await sessionOf(withSession[3].id);
    G.patch(s3, { paymentStatus: "paid", livemode: true });
    expect(await pay.confirmFromSession(s3, "evt_live", "checkout.session.completed")).toMatchObject({ outcome: "ignored", reason: "livemode_not_allowed" });
    const s4 = await sessionOf(withSession[4].id);
    G.patch(s4, { paymentStatus: "paid", currency: "usd" });
    expect((await pay.confirmFromSession(s4, "evt_cur", "checkout.session.completed")).outcome).toBe("ignored");

    await runJobs({ budgetMs: 2000 });
    expect(ai.aiCallCount()).toBe(0);
    expect(AI.state.calls).toBe(0);
    expect(await jobsOf("analyze_order")).toHaveLength(0);
    for (const o of orders) { expect((await fresh(o.id)).status).toBe(o.status); expect(await store.getReportByOrder(o.id)).toBeNull(); }
    expect((await store.listAllPayments()).filter((p) => p.orderId.startsWith("ord_t") && p.status === "paid")).toHaveLength(0);
  });

  it("the AI adapter refuses a call made outside paid worker context", async () => {
    const store = await getStore();
    const property = (await store.getProperty("p01"))!;
    await expect(ai.aiAnalyze("ord_none", { property, needs: { mustHave: [], niceToHave: [], notes: "", architectQuestion: "" }, catalog: [], files: [], maxOutputTokens: 100 })).rejects.toThrow("ai_outside_paid_work");
    expect(ai.aiCallCount()).toBe(0);
  });

  it("an invalid webhook signature is rejected before anything is read", () => {
    const payload = JSON.stringify({ id: "evt_sig", object: "event", type: "checkout.session.completed", data: { object: { id: "cs_x" } } });
    expect(() => Stripe.webhooks.constructEvent(payload, "t=1,v1=deadbeef", process.env.STRIPE_WEBHOOK_SECRET!)).toThrow();
    const good = Stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET! });
    expect(Stripe.webhooks.constructEvent(payload, good, process.env.STRIPE_WEBHOOK_SECRET!).id).toBe("evt_sig");
    expect(() => Stripe.webhooks.constructEvent(payload.replace("cs_x", "cs_y"), good, process.env.STRIPE_WEBHOOK_SECRET!)).toThrow();
  });
});

describe("2. one payment → one job → one analysis", () => {
  it("10 parallel duplicate confirmations create one job and one AI call; reopening and PDF cost nothing", async () => {
    const store = await getStore();
    const o = await newOrder("anon-dup");
    const { payment } = await pay.startCheckout(o, "basic");
    G.pay(payment.providerRef!);
    const ids = ["evt_a", "evt_a", "evt_a", "evt_b", "evt_b", "evt_c", "evt_d", "evt_e", "evt_a", "evt_f"];
    const res = await Promise.all(ids.map((id, i) => pay.confirmFromSession(payment.providerRef!, id, i % 2 ? "checkout.session.async_payment_succeeded" : "checkout.session.completed")));
    expect(res.filter((r) => r.outcome === "first")).toHaveLength(1);
    expect(res.every((r) => ["first", "duplicate_event", "already_paid"].includes(r.outcome))).toBe(true);
    expect(await jobsOf("analyze_order", o.id)).toHaveLength(1);
    expect((await store.listPayments(o.id)).filter((p) => p.status === "paid")).toHaveLength(1);

    await Promise.all([runJobs({ budgetMs: 5000 }), runJobs({ budgetMs: 5000 })]); // two workers at once
    expect((await fresh(o.id)).status).toBe("report_ready");
    expect(ai.aiCallCount()).toBe(1);
    expect((await store.listRows("ai_runs", { orderId: o.id })).filter((r) => r.status === "done")).toHaveLength(1);
    expect((await store.listRows("cost_entries", { orderId: o.id })).filter((c) => c.status === "ai")).toHaveLength(1);

    // open again, run again, render the PDF twice: no new paid call
    expect(await processOrder(o.id)).toBe("exists");
    expect((await pay.confirmFromSession(payment.providerRef!, "evt_late", "checkout.session.completed")).outcome).toBe("already_paid");
    await runJobs({ budgetMs: 2000 });
    const report = (await store.getReportByOrder(o.id))!;
    const a = await renderReportPdf(report, { title: "Тристаен в Лозенец", orderId: o.id });
    const b = await renderReportPdf(report, { title: "Тристаен в Лозенец", orderId: o.id });
    expect(a.length).toBeGreaterThan(5000);
    expect(b.length).toBeGreaterThan(5000);
    expect(ai.aiCallCount()).toBe(1);
    expect(await jobsOf("analyze_order", o.id)).toHaveLength(1);
  });

  it("a stored AI result is reused after a crash between the AI call and the report", async () => {
    const store = await getStore();
    const o = await newOrder("anon-reuse");
    await payFor(o);
    await runJobs({ budgetMs: 5000 });
    expect(ai.aiCallCount()).toBe(1);
    // simulate: report lost / never written, order back to failed
    const db = JSON.parse(fs.readFileSync(path.join(process.env.DATA_DIR!, "db.json"), "utf8"));
    db.reports = db.reports.filter((r: { orderId: string }) => r.orderId !== o.id);
    db.orders.find((x: Order) => x.id === o.id).status = "analysis_failed";
    fs.writeFileSync(path.join(process.env.DATA_DIR!, "db.json"), JSON.stringify(db));
    expect(await processOrder(o.id)).toBe("created");
    expect(ai.aiCallCount()).toBe(1); // intermediate result reused
    expect(await store.getReportByOrder(o.id)).not.toBeNull();
  });

  it("delayed payment: completed while unpaid starts nothing; async_payment_succeeded does", async () => {
    const o = await newOrder("anon-delayed");
    const { payment } = await pay.startCheckout(o, "basic");
    const obj = { id: payment.providerRef!, payment_status: "unpaid", metadata: { payment_id: payment.id, order_id: o.id } };
    expect(await pay.handleStripeEvent(stripeEvent("checkout.session.completed", obj, "evt_d1"))).toMatchObject({ outcome: "ignored", reason: "not_paid" });
    await runJobs({ budgetMs: 2000 });
    expect(await jobsOf("analyze_order", o.id)).toHaveLength(0);
    expect((await fresh(o.id)).status).toBe("awaiting_payment");
    expect(ai.aiCallCount()).toBe(0);
    G.pay(payment.providerRef!);
    expect((await pay.handleStripeEvent(stripeEvent("checkout.session.async_payment_succeeded", obj, "evt_d2"))).outcome).toBe("first");
    await runJobs({ budgetMs: 5000 });
    expect((await fresh(o.id)).status).toBe("report_ready");
    expect(ai.aiCallCount()).toBe(1);
  });

  it("failed and expired sessions keep the draft and start nothing", async () => {
    const store = await getStore();
    const o = await newOrder("anon-failed");
    const { payment } = await pay.startCheckout(o, "basic");
    const obj = { id: payment.providerRef!, metadata: { payment_id: payment.id, order_id: o.id } };
    expect((await pay.handleStripeEvent(stripeEvent("checkout.session.async_payment_failed", obj, "evt_f1"))).outcome).toBe("first");
    expect((await store.getPayment(payment.id))!.status).toBe("failed");
    expect(await fresh(o.id)).toMatchObject({ status: "awaiting_payment", paymentState: "failed" });
    // the buyer can try again: a new pending payment for the same draft
    const again = await pay.startCheckout(await fresh(o.id), "basic");
    expect((await pay.handleStripeEvent(stripeEvent("checkout.session.expired", { id: again.payment.providerRef!, metadata: { payment_id: again.payment.id } }, "evt_f2"))).outcome).toBe("first");
    expect(await fresh(o.id)).toMatchObject({ status: "awaiting_payment", paymentState: "expired" });
    expect(ai.aiCallCount()).toBe(0);
  });

  it("full refund before the worker runs: no AI call, order refunded", async () => {
    const store = await getStore();
    const o = await newOrder("anon-refund");
    const { payment } = await payFor(o);
    const intent = (await store.getPayment(payment.id))!.paymentIntent!;
    const ev = stripeEvent("charge.refunded", { id: "ch_1", payment_intent: intent, amount: 1900, amount_refunded: 1900, livemode: false }, "evt_r1");
    expect((await pay.handleStripeEvent(ev)).outcome).toBe("first");
    expect((await pay.handleStripeEvent(ev)).outcome).toBe("duplicate_event");
    await runJobs({ budgetMs: 3000 });
    expect(await fresh(o.id)).toMatchObject({ status: "refunded", paymentState: "refunded" });
    expect(await processOrder(o.id)).toBe("refunded");
    expect(ai.aiCallCount()).toBe(0);
    expect(await store.getReportByOrder(o.id)).toBeNull();
  });

  it("a refund the webhook has not told us about is caught by asking the provider just before paid work", async () => {
    const o = await newOrder("anon-refund2");
    const { payment } = await payFor(o);
    G.refunds.set(payment.id, 1900);
    await runJobs({ budgetMs: 3000 });
    expect((await fresh(o.id)).status).toBe("refunded");
    expect(ai.aiCallCount()).toBe(0);
  });

  it("partial refund: recorded, the analysis still runs once", async () => {
    const store = await getStore();
    const o = await newOrder("anon-partial");
    const { payment } = await payFor(o);
    const p = (await store.getPayment(payment.id))!;
    G.refunds.set(payment.id, 500);
    expect((await pay.applyRefund(p, 500, "evt_pr1")).outcome).toBe("first");
    expect(await store.getPayment(payment.id)).toMatchObject({ status: "partially_refunded", refundedCents: 500 });
    await runJobs({ budgetMs: 5000 });
    expect(await fresh(o.id)).toMatchObject({ status: "report_ready", paymentState: "partially_refunded" });
    expect(ai.aiCallCount()).toBe(1);
  });

  it("worker interrupted mid AI call: outcome unknown → needs_attention, a service task, no blind second call", async () => {
    const store = await getStore();
    const o = await newOrder("anon-interrupt");
    await payFor(o);
    AI.state.mode = "timeout";
    await runJobs({ budgetMs: 5000 });
    expect(await fresh(o.id)).toMatchObject({ status: "needs_attention", lastErrorCode: "ai_outcome_unknown" });
    expect(ai.aiCallCount()).toBe(1);
    expect((await store.listRows("ai_runs", { orderId: o.id })).map((r) => r.status)).toEqual(["started"]);
    expect((await store.listRows("service_tasks", { orderId: o.id })).filter((t) => t.status === "open")).toHaveLength(1);
    // the provider is fine again, the queue runs again: still no second paid call without a person
    AI.state.mode = "ok";
    expect(await processOrder(o.id)).toBe("needs_attention");
    await forceDue(); await runJobs({ budgetMs: 2000 });
    expect(ai.aiCallCount()).toBe(1);
    expect((await store.listPayments(o.id)).filter((p) => p.status === "paid")).toHaveLength(1); // no new payment asked
  });

  it("a run left 'started' by a killed worker is never repeated automatically", async () => {
    const store = await getStore();
    const o = await newOrder("anon-killed");
    await payFor(o);
    await store.insertRow("ai_runs", { id: crypto.randomUUID(), orderId: o.id, uniq: `ai:${o.id}:1`, status: "started", createdAt: new Date().toISOString(), data: {} });
    await runJobs({ budgetMs: 3000 });
    expect((await fresh(o.id)).status).toBe("needs_attention");
    expect(ai.aiCallCount()).toBe(0);
  });

  it("a stale 'processing' order (worker died before the AI call) is picked up again", async () => {
    const store = await getStore();
    const o = await newOrder("anon-stale");
    await payFor(o);
    await store.updateOrder({ ...(await fresh(o.id)), status: "processing", updatedAt: new Date(Date.now() - 11 * 60 * 1000).toISOString() });
    await runJobs({ budgetMs: 5000 });
    expect((await fresh(o.id)).status).toBe("report_ready");
    expect(ai.aiCallCount()).toBe(1);
  });

  it("an expired job lock is taken over by the next worker", async () => {
    const store = await getStore();
    const o = await newOrder("anon-lock");
    await payFor(o);
    const [job] = await store.claimJobs(new Date().toISOString(), 5, 300); // worker A takes it and dies
    expect(job.status).toBe("running");
    expect((await runJobs({ budgetMs: 1000 })).ran).toBe(0); // still locked
    await store.updateRow("jobs", { ...job, data: { ...job.data, lockedUntil: new Date(Date.now() - 1000).toISOString() } });
    expect((await runJobs({ budgetMs: 5000 })).done).toBeGreaterThanOrEqual(1);
    expect((await fresh(o.id)).status).toBe("report_ready");
    expect(ai.aiCallCount()).toBe(1);
  });

  it("a definite AI refusal is retried only within the package limit, then goes to a person", async () => {
    const store = await getStore();
    const o = await newOrder("anon-refusal");
    await payFor(o, "basic");
    AI.state.mode = "refusal";
    await runJobs({ budgetMs: 3000 });
    expect((await fresh(o.id)).status).toBe("analysis_failed");
    AI.state.mode = "ok";
    await forceDue(); await runJobs({ budgetMs: 3000 });
    expect(await fresh(o.id)).toMatchObject({ status: "needs_attention", lastErrorCode: "ai_call_limit" });
    expect(ai.aiCallCount()).toBe(CATALOG.basic.limits.maxAiCalls);
    expect((await store.listRows("ai_runs", { orderId: o.id })).length).toBe(1);
  });

  it("a job that keeps failing is parked as dead after the attempt limit", async () => {
    const store = await getStore();
    const o = await newOrder("anon-dead");
    await payFor(o, "pro");
    for (let i = 0; i < MAX_JOB_ATTEMPTS + 2; i++) {
      await store.setFlag("fail_next_analysis", true);
      await forceDue();
      await runJobs({ budgetMs: 2000 });
    }
    await store.setFlag("fail_next_analysis", false);
    const [job] = await jobsOf("analyze_order", o.id);
    expect(job.status).toBe("dead");
    expect((job.data as { attempts: number }).attempts).toBe(MAX_JOB_ATTEMPTS);
    expect((await store.listRows("service_tasks", { orderId: o.id })).some((t) => (t.data as { reason: string }).reason === "job_dead")).toBe(true);
    expect(ai.aiCallCount()).toBe(0);
  });
});

describe("3. access and Premium approval", () => {
  it("a second client cannot read another client's order", async () => {
    const a = await register("owner-a@example.com");
    const b = await register("owner-b@example.com");
    const o = await newOrder(a.id);
    expect(await getOwnedOrder(o.id, a.id)).not.toBeNull();
    expect(await getOwnedOrder(o.id, b.id)).toBeNull();
    expect(await getOwnedOrder(o.id, null)).toBeNull();
    expect(await canReadOrderAs(o, a.id)).toBe("owner");
    expect(await canReadOrderAs(o, b.id)).toBeNull();
    expect(await canReadOrderAs(o, "not-an-account")).toBeNull();
    expect(await canReadOrderAs(o, null)).toBeNull();
  });

  it("Premium stays locked until the assigned architect approves", async () => {
    const store = await getStore();
    const mk = async (email: string, role: "expert" | "client") => { const a = await register(email); await store.upsertAccount({ ...a, role }); return (await store.getAccount(a.id))!; };
    const expert = await mk("architect-1@example.com", "expert");
    const other = await mk("architect-2@example.com", "expert");
    const client = await register("premium-buyer@example.com");
    const stranger = await register("stranger@example.com");
    process.env.PREMIUM_AVAILABLE = "1";
    const o = await newOrder(client.id);
    await payFor(o, "premium");
    await runJobs({ budgetMs: 8000 });
    expect((await fresh(o.id)).status).toBe("expert_review"); // analysed, not published
    expect((await store.listRows("activity_events", { orderId: o.id })).some((e) => e.status === "report_ready")).toBe(false);
    const review = (await store.getRowByUniq("expert_reviews", `review:${o.id}`))!;
    expect(review.status).toBe("assigned");
    expect((review.data as { expertId: string }).expertId).toBe(expert.id);

    expect(await canReadOrderAs(await fresh(o.id), expert.id)).toBe("expert");
    expect(await canReadOrderAs(await fresh(o.id), other.id)).toBeNull();
    expect(await canReadOrderAs(await fresh(o.id), stranger.id)).toBeNull();

    const opinion = "Разпределението е функционално, но втората спалня е проходна според схемата. Препоръчвам оразмерен план преди оглед.";
    await expect(reviewAction(other, review.id, "approve", opinion)).rejects.toMatchObject({ status: 403 });
    await expect(reviewAction(client, review.id, "approve", opinion)).rejects.toBeInstanceOf(ExpertError);
    await expect(reviewAction(client, review.id, "approve", opinion)).rejects.toMatchObject({ status: 403 });
    await expect(reviewAction(expert, review.id, "approve", "кратко")).rejects.toMatchObject({ status: 400 });
    expect((await fresh(o.id)).status).toBe("expert_review");
    await runJobs({ budgetMs: 2000 }); await processOrder(o.id);
    expect((await fresh(o.id)).status).toBe("expert_review"); // re-running the worker does not publish it either

    await reviewAction(expert, review.id, "start");
    expect((await store.getRow("expert_reviews", review.id))!.status).toBe("in_review");
    await reviewAction(expert, review.id, "approve", opinion, 45);
    expect((await fresh(o.id)).status).toBe("report_ready");
    const report = (await store.getReportByOrder(o.id))!;
    expect(report.extras!.expertOpinion).toMatchObject({ text: opinion, approvedBy: expert.email });
    expect(report.version).toBe(2);
    await expect(reviewAction(expert, review.id, "approve", opinion)).rejects.toMatchObject({ status: 400 });
    expect((await store.listRows("audit_log")).some((r) => r.status === "expert_review_approve" && (r.data as { target: string }).target === review.id)).toBe(true);
    expect(ai.aiCallCount()).toBe(1);
  });
});

describe("4. CRM sync (mock GoHighLevel)", () => {
  const fieldsOf = (email: string) => [...ghl.contacts.values()].find((c) => c.email === email)!.customFields;

  it("registration without consent: one contact, one imot_registered, no opt-in on any channel", async () => {
    const store = await getStore();
    const u = await register("no-consent@example.com");
    await runJobs({ budgetMs: 5000 });
    expect(ghl.contacts.size).toBe(1);
    expect(ghl.tagAdds.filter((t) => t.tag === "imot_registered")).toHaveLength(1);
    expect(ghl.tagAdds.filter((t) => t.tag !== "imot_registered")).toHaveLength(0);
    expect(fieldsOf(u.email)).toMatchObject({ external_user_id: u.id, source: "imot", email_opt_in: "no", sms_opt_in: "no" });
    const c = await currentConsent(u.id);
    expect(c.email).toMatchObject({ known: true, granted: false });
    expect(c.sms).toMatchObject({ known: true, granted: false });
    expect((await store.getRowByUniq("crm_contacts", `user:${u.id}`))!.status).toBe("linked");
    // signing in again does not register again
    jar.clear(); await signIn(u.email, "email", { terms: true, emailOptIn: false, smsOptIn: false });
    await runJobs({ budgetMs: 3000 });
    expect(ghl.contacts.size).toBe(1);
    expect(ghl.tagAdds.filter((t) => t.tag === "imot_registered")).toHaveLength(1);
    expect((await store.listRows("crm_outbox", { ownerId: u.id })).filter((r) => (r.data as { event: string }).event === "user_registered")).toHaveLength(1);
  });

  it("email-only opt-in gives no SMS; unsubscribe syncs; registering again never switches a refusal back on", async () => {
    const store = await getStore();
    const u = await register("email-only@example.com", { terms: true, emailOptIn: true, smsOptIn: false });
    await runJobs({ budgetMs: 5000 });
    expect(fieldsOf(u.email)).toMatchObject({ email_opt_in: "yes", sms_opt_in: "no" });
    expect([...ghl.contacts.values()][0].dnd).toBe(false);

    expect(await recordConsent(u.id, "email", false, "settings")).toBe(true);
    await runJobs({ budgetMs: 5000 });
    expect(fieldsOf(u.email).email_opt_in).toBe("no");

    jar.clear(); await signIn(u.email, "email", { terms: true, emailOptIn: true, smsOptIn: true, phone: "+359888123456" });
    await runJobs({ budgetMs: 5000 });
    expect((await currentConsent(u.id)).email.granted).toBe(false);
    expect((await currentConsent(u.id)).sms.granted).toBe(false);
    expect(fieldsOf(u.email)).toMatchObject({ email_opt_in: "no", sms_opt_in: "no" });
    // history keeps channel, time, text version and source
    const hist = await store.listRows("consent_events", { ownerId: u.id });
    expect(hist.filter((h) => h.status === "email").length).toBe(2);
    expect(hist.every((h) => (h.data as { textVersion?: string; source?: string }).textVersion && (h.data as { source?: string }).source && h.createdAt)).toBe(true);
  });

  it("DND set in the CRM is taken over and never pushed back off", async () => {
    const u = await register("dnd@example.com", { terms: true, emailOptIn: true, smsOptIn: false });
    await runJobs({ budgetMs: 5000 });
    const c = [...ghl.contacts.values()][0];
    c.dndChannels.email = true; // unsubscribed inside GoHighLevel
    expect((await reconcileCrm()).dndApplied).toBe(1);
    await runJobs({ budgetMs: 5000 });
    expect((await currentConsent(u.id)).email).toMatchObject({ granted: false, source: "reconcile" });
    expect(c.customFields.email_opt_in).toBe("no");
    expect(c.dndChannels.email).toBe(true);
  });

  it("a purchase sends the stage events; a second order re-adds the tag with the new order id", async () => {
    const store = await getStore();
    const u = await register("buyer-crm@example.com");
    const o1 = await newOrder(u.id);
    await payFor(o1, "basic");
    await runJobs({ budgetMs: 8000 });
    expect((await fresh(o1.id)).status).toBe("report_ready");
    const sent = (await store.listRows("crm_outbox", { ownerId: u.id })).filter((r) => r.status === "sent").map((r) => (r.data as { event: string }).event);
    expect(sent).toEqual(expect.arrayContaining(["user_registered", "imot_checkout", "imot_paid", "imot_report_ready"]));
    const c = [...ghl.contacts.values()][0];
    expect(c.tags).toEqual(expect.arrayContaining(["imot_registered", "imot_checkout", "imot_paid", "imot_report_ready"]));
    expect(c.customFields).toMatchObject({ last_package: "basic", last_order_id: o1.id });
    expect(JSON.stringify([...ghl.contacts.values()])).not.toMatch(/p01|Лозенец|cs_test|pay_|\/orders\//); // no property, payment or link data

    const o2 = await newOrder(u.id);
    await payFor(o2, "pro");
    await runJobs({ budgetMs: 8000 });
    expect(ghl.tagAdds.filter((t) => t.tag === "imot_paid")).toHaveLength(2);
    expect(ghl.tagAdds.filter((t) => t.tag === "imot_report_ready")).toHaveLength(2);
    expect(ghl.tagAdds.filter((t) => t.tag === "imot_registered")).toHaveLength(1);
    expect(c.customFields).toMatchObject({ last_package: "pro", last_order_id: o2.id });
    expect(ghl.contacts.size).toBe(1);
  });

  it("a full refund sends imot_refunded", async () => {
    const store = await getStore();
    const u = await register("refund-crm@example.com");
    const o = await newOrder(u.id);
    const { payment } = await payFor(o);
    await pay.applyRefund((await store.getPayment(payment.id))!, 1900, "evt_crm_refund");
    await runJobs({ budgetMs: 5000 });
    expect([...ghl.contacts.values()][0].tags).toContain("imot_refunded");
    expect([...ghl.contacts.values()][0].tags).not.toContain("imot_report_ready");
  });

  it("GoHighLevel down: nothing is blocked; limited retries with growing delays; then a review queue", async () => {
    const store = await getStore();
    ghl.failWith = new GhlError(503, true);
    const u = await register("ghl-down@example.com", { terms: true, emailOptIn: true, smsOptIn: false });
    expect(u.id).toBeTruthy();
    const o = await newOrder(u.id);
    await payFor(o);
    await runJobs({ budgetMs: 8000 });
    expect((await fresh(o.id)).status).toBe("report_ready"); // registration, checkout and report all went through
    expect(ghl.calls.upsert).toBe(0);
    const crmJobs = (await jobsOf("crm_sync")).filter((j) => j.ownerId === u.id);
    expect(crmJobs.every((j) => j.status === "queued")).toBe(true);
    expect(crmJobs.every((j) => Date.parse((j.data as { runAfter: string }).runAfter) > Date.now() + 30_000)).toBe(true); // first backoff ≥ ~1 min
    const delays: number[] = [];
    for (let i = 0; i < MAX_CRM_ATTEMPTS + 1; i++) {
      await forceDue();
      const before = Date.now();
      await runJobs({ budgetMs: 8000 });
      const j = (await jobsOf("crm_sync")).find((x) => x.ownerId === u.id && x.status === "queued");
      if (j) delays.push(Date.parse((j.data as { runAfter: string }).runAfter) - before);
    }
    expect(delays.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < delays.length; i++) expect(delays[i]).toBeGreaterThan(delays[i - 1]);
    const rows = await store.listRows("crm_outbox", { ownerId: u.id });
    expect(rows.length).toBeGreaterThanOrEqual(4);
    expect(rows.every((r) => r.status === "dead")).toBe(true);
    expect(rows.every((r) => (r.data as { attempts: number }).attempts === MAX_CRM_ATTEMPTS)).toBe(true);
    expect(JSON.stringify(rows)).not.toMatch(/Bearer|token/i);
    // safe retry once the CRM is back
    ghl.failWith = null;
    for (const r of rows) expect(await syncOutboxRow(r.id)).toBe("done");
    expect(ghl.contacts.size).toBe(1);
    expect(ghl.tagAdds.filter((t) => t.tag === "imot_registered")).toHaveLength(1);
  });

  it("429 is retried; a 4xx ends as failed for review", async () => {
    const store = await getStore();
    ghl.failWith = new GhlError(429, true, 30);
    const u = await register("ghl-429@example.com");
    const rows = await store.listRows("crm_outbox", { ownerId: u.id });
    expect(await syncOutboxRow(rows[0].id)).toBe("retry");
    expect((await store.getRow("crm_outbox", rows[0].id))!).toMatchObject({ status: "pending", data: { attempts: 1, lastError: 429 } });
    ghl.failWith = new GhlError(400, false);
    expect(await syncOutboxRow(rows[0].id)).toBe("stopped");
    expect((await store.getRow("crm_outbox", rows[0].id))!.status).toBe("failed");
    expect(ghl.calls.upsert).toBe(0);
  });

  it("a different person's contact with the same email stops the sync as a conflict — no merge, no write", async () => {
    const store = await getStore();
    ghl.contacts.set("foreign_1", { id: "foreign_1", email: "shared@example.com", tags: ["someone-elses-tag"], customFields: { external_user_id: "another-system-user" }, dnd: false, dndChannels: { email: false, sms: false } });
    const u = await register("shared@example.com");
    await runJobs({ budgetMs: 5000 });
    expect(ghl.calls.upsert).toBe(0);
    expect(ghl.calls.addTags).toBe(0);
    expect(ghl.contacts.get("foreign_1")!.tags).toEqual(["someone-elses-tag"]);
    expect((await store.getRowByUniq("crm_contacts", `user:${u.id}`))!.status).toBe("conflict");
    expect((await store.listRows("crm_outbox", { ownerId: u.id })).every((r) => r.status === "conflict")).toBe(true);
  });

  it("existing foreign tags on our own contact are kept", async () => {
    const u = await register("tags@example.com");
    await runJobs({ budgetMs: 5000 });
    const c = [...ghl.contacts.values()][0];
    c.tags.push("vip-from-sales");
    const o = await newOrder(u.id);
    await payFor(o);
    await runJobs({ budgetMs: 8000 });
    expect(c.tags).toContain("vip-from-sales");
    expect(c.tags).toContain("imot_paid");
  });
});

describe("5. PDF", () => {
  it("renders an A4 PDF with embedded Cyrillic font from a stored report, without paid calls", async () => {
    const store = await getStore();
    const o = await newOrder("anon-pdf");
    await payFor(o, "pro");
    await runJobs({ budgetMs: 5000 });
    const before = ai.aiCallCount();
    const report = (await store.getReportByOrder(o.id))!;
    expect(report.package).toBe("pro");
    expect(report.extras!.viewingQuestions.length).toBeGreaterThan(0);
    expect(report.extras!.budget).toBeDefined();
    expect(report.extras!.negotiation!.length).toBeGreaterThan(0);
    const pdf = await renderReportPdf(report, { title: "Тристаен в Лозенец — „Ѝ, щ, ъ, ю, я“ № 5, 72 m², 185 000 €", orderId: o.id });
    const head = Buffer.from(pdf.slice(0, 5)).toString("latin1");
    const body = Buffer.from(pdf).toString("latin1");
    expect(head).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(5000);
    void body;
    // pdf-lib packs objects into compressed streams, so look at the parsed document
    const parsed = await PDFDocument.load(pdf);
    expect(parsed.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(parsed.getPage(0).getSize()).toMatchObject({ width: 595.28, height: 841.89 });
    const dicts = parsed.context.enumerateIndirectObjects().map(([, obj]) => (obj instanceof PDFStream ? obj.dict : obj)).filter((x): x is PDFDict => x instanceof PDFDict);
    expect(dicts.some((d) => d.has(PDFName.of("FontFile2")) || d.has(PDFName.of("FontFile3")))).toBe(true); // an embedded font program
    expect(dicts.some((d) => String(d.get(PDFName.of("BaseFont")) ?? d.get(PDFName.of("FontName")) ?? "").includes("Montserrat"))).toBe(true);
    expect(ai.aiCallCount()).toBe(before);
  });
});

describe("6. checkout cannot double charge", () => {
  it("double click, sequential and parallel, lands on one payment and one session", async () => {
    const store = await getStore();
    const o = await newOrder("anon-click");
    const c0 = G.calls.create, k0 = G.byKey.size;
    const a = await pay.startCheckout(o, "basic");
    const b = await pay.startCheckout(await fresh(o.id), "basic");
    expect(b.url).toBe(a.url);
    expect(b.payment.id).toBe(a.payment.id);
    expect(G.calls.create - c0).toBe(1); // the second click never reached the provider
    expect(await store.listPayments(o.id)).toHaveLength(1);

    const o2 = await newOrder("anon-click2");
    const res = await Promise.all([1, 2, 3, 4].map(() => pay.startCheckout(o2, "basic")));
    expect(new Set(res.map((r) => r.url)).size).toBe(1);
    expect(new Set(res.map((r) => r.payment.id)).size).toBe(1);
    expect(await store.listPayments(o2.id)).toHaveLength(1);
    expect(G.byKey.size - k0).toBe(2); // one provider session per payment id (same idempotency key)
  });

  it("price, package and input are fixed on the server", async () => {
    const o = await newOrder("anon-fix");
    const { payment } = await pay.startCheckout(o, "pro");
    expect(payment).toMatchObject({ amountCents: 4900, currency: "eur", package: "pro", status: "pending" });
    expect(await fresh(o.id)).toMatchObject({ package: "pro", priceCents: 4900, priceVersion: payment.priceVersion, inputHash: payment.inputHash, paymentState: "pending" });
    await expect(pay.startCheckout(await fresh(o.id), "gold")).rejects.toMatchObject({ code: "bad_package" });
    await expect(pay.startCheckout(await fresh(o.id), { priceCents: 1 })).rejects.toMatchObject({ code: "bad_package" });
  });

  it("changing the package expires the old pending payment", async () => {
    const store = await getStore();
    const o = await newOrder("anon-switch");
    const a = await pay.startCheckout(o, "basic");
    const b = await pay.startCheckout(await fresh(o.id), "pro");
    expect(b.payment.id).not.toBe(a.payment.id);
    expect((await store.getPayment(a.payment.id))!.status).toBe("expired");
    expect(G.expired).toContain(a.payment.providerRef);
    // the old session being paid late no longer matches the order → not fulfilled
    G.pay(a.payment.providerRef!);
    expect((await pay.confirmFromSession(a.payment.providerRef!, "evt_old_session", "checkout.session.completed")).outcome).toBe("ignored");
    expect((await store.listPayments(o.id)).filter((p) => p.status === "pending")).toHaveLength(1);
  });

  it("a payment for input that changed afterwards is not fulfilled automatically", async () => {
    const store = await getStore();
    const o = await newOrder("anon-changed");
    const { payment } = await pay.startCheckout(o, "basic");
    await store.updateOrder({ ...(await fresh(o.id)), inputHash: "tampered" });
    G.pay(payment.providerRef!);
    expect(await pay.confirmFromSession(payment.providerRef!, "evt_changed", "checkout.session.completed")).toMatchObject({ outcome: "ignored", reason: "order_changed" });
  });

  it("refuses Premium without an architect, a draft, and a paid order", async () => {
    const o = await newOrder("anon-prem");
    await expect(pay.startCheckout(o, "premium")).rejects.toMatchObject({ code: "premium_unavailable" });
    process.env.PREMIUM_AVAILABLE = "1";
    expect((await pay.startCheckout(o, "premium")).payment.amountCents).toBe(14900);
    const d = await newOrder("anon-draft", { status: "draft" });
    await expect(pay.startCheckout(d, "basic")).rejects.toMatchObject({ code: "not_ready" });
    const nr = await newOrder("anon-notready");
    await expect(pay.startCheckout({ ...nr, readiness: { ...nr.readiness, ready: false } }, "basic")).rejects.toMatchObject({ code: "not_ready" });
    const p = await newOrder("anon-paid");
    await payFor(p);
    await expect(pay.startCheckout(await fresh(p.id), "basic")).rejects.toMatchObject({ code: "not_ready" }); // already past awaiting_payment
    await (await getStore()).updateOrder({ ...(await fresh(p.id)), status: "awaiting_payment" });
    await expect(pay.startCheckout(await fresh(p.id), "pro")).rejects.toMatchObject({ code: "already_paid" });
  });

  it("a real sale is refused while critical configuration is missing", async () => {
    const o = await newOrder("anon-block");
    const saved = process.env.STRIPE_WEBHOOK_SECRET;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    try {
      await expect(pay.startCheckout(o, "basic")).rejects.toMatchObject({ code: "sales_blocked" });
    } finally { process.env.STRIPE_WEBHOOK_SECRET = saved; }
    pay.setPaymentGateway(null);
    const key = process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_SECRET_KEY;
    const env = process.env as Record<string, string | undefined>;
    const nodeEnv = env.NODE_ENV;
    try {
      env.NODE_ENV = "production"; // no Stripe, production build, no explicit demo switch → no mock payment either
      await expect(pay.startCheckout(o, "basic")).rejects.toMatchObject({ code: "payments_unavailable" });
    } finally { env.NODE_ENV = nodeEnv; process.env.STRIPE_SECRET_KEY = key; pay.setPaymentGateway(G.gw); }
  });
});

describe("7. configuration check", () => {
  it("lists what blocks a production sale and never echoes a value", () => {
    const secretish = { NODE_ENV: "production", APP_URL: "https://imot.example.bg", SESSION_SECRET: "s".repeat(40), STRIPE_SECRET_KEY: "sk_test_SECRETVALUE123", STRIPE_WEBHOOK_SECRET: "whsec_SECRETVALUE456", AI_API_KEY: "ai-SECRETVALUE789", GHL_TOKEN: "pit-SECRETVALUE000" } as unknown as NodeJS.ProcessEnv;
    const blockers = salesBlockers(secretish);
    expect(blockers).toEqual(expect.arrayContaining(["SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY", "WORKER_SECRET", "RESEND_API_KEY + EMAIL_FROM", "ADMIN_TOKEN"]));
    expect(blockers).not.toContain("STRIPE_SECRET_KEY");
    expect(blockers).not.toContain("APP_URL");
    const dump = JSON.stringify(checkConfig(secretish)) + JSON.stringify(blockers);
    expect(dump).not.toMatch(/SECRETVALUE|imot\.example\.bg|ssssssss/);

    expect(salesBlockers({ NODE_ENV: "production" } as unknown as NodeJS.ProcessEnv)).toEqual(expect.arrayContaining(["APP_URL", "SESSION_SECRET", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "AI_API_KEY"]));
    expect(salesBlockers({ NODE_ENV: "production", STRIPE_SECRET_KEY: "sk_live_x" } as unknown as NodeJS.ProcessEnv)).toContain("STRIPE_SECRET_KEY");
    expect(salesBlockers({ NODE_ENV: "production", APP_URL: "http://localhost:3000" } as unknown as NodeJS.ProcessEnv)).toContain("APP_URL");
    // local test mode needs only Stripe's own pair
    expect(salesBlockers({ NODE_ENV: "development", STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x" } as unknown as NodeJS.ProcessEnv)).toEqual([]);
    const full = { NODE_ENV: "production", APP_URL: "https://a.bg", SESSION_SECRET: "x".repeat(32), SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k", STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x", WORKER_SECRET: "w".repeat(24), AI_API_KEY: "k", RESEND_API_KEY: "k", EMAIL_FROM: "a@a.bg", ADMIN_TOKEN: "t".repeat(16) } as unknown as NodeJS.ProcessEnv;
    expect(salesBlockers(full)).toEqual([]);
  });
});
