import "server-only";
import { config } from "../config";
import { CATALOG } from "../catalog";
import { getStore } from "../store";
import { newId } from "../session";
import { activity, cost, enqueue, row, serviceTask } from "../ops";
import { crmEvent } from "../crm/outbox";
import { paymentGateway } from "../payments";
import { aiAnalyze, aiAvailable, aiCostCents, withPaidWork } from "../ai/gateway";
import type { Order, Payment, Report } from "../types";
import { buildSourceCatalog } from "./sources";
import { demoAnalyze } from "./demo";
import { applyGuards } from "./guards";
import { buildExtras } from "./extras";
import type { AiReportT } from "./schema";

export type ProcessResult = "created" | "exists" | "not_paid" | "refunded" | "needs_attention" | "retry";
const STALE_MS = 10 * 60 * 1000;

/** The paid payment for an order, re-checked with the provider for refunds. */
async function payableFor(order: Order): Promise<{ payment: Payment } | { stop: "not_paid" | "refunded" }> {
  const store = await getStore();
  const pays = await store.listPayments(order.id);
  if (pays.some((p) => p.status === "refunded")) return { stop: "refunded" };
  const payment = pays.find((p) => p.status === "paid" || p.status === "partially_refunded");
  if (!payment) return { stop: "not_paid" };
  const gw = paymentGateway();
  if (gw && gw.name === payment.provider) {
    const refunded = await gw.refundedCents(payment).catch(() => null);
    if (refunded !== null && refunded >= payment.amountCents) {
      await store.updatePayment({ ...payment, status: "refunded", refundedCents: refunded });
      return { stop: "refunded" };
    }
  }
  return { payment };
}

async function attention(order: Order, reason: string): Promise<"needs_attention"> {
  const store = await getStore();
  const cur = (await store.getOrder(order.id)) ?? order;
  await store.updateOrder({ ...cur, status: "needs_attention", lastErrorCode: reason, updatedAt: new Date().toISOString() });
  await serviceTask(order.id, order.ownerId, reason);
  return "needs_attention";
}

/**
 * The worker's job for a paid order. Safe to run any number of times:
 * it starts only for a payment that is paid and not refunded, the AI result
 * is stored before anything is built on it, and an AI call whose outcome is
 * unknown is never repeated automatically.
 */
export async function processOrder(orderId: string): Promise<ProcessResult> {
  const store = await getStore();
  let order = await store.getOrder(orderId);
  if (!order) return "not_paid";
  if (await store.getReportByOrder(orderId)) return finish(order, "exists");
  const pay = await payableFor(order);
  if ("stop" in pay) {
    if (pay.stop === "refunded" && order.status !== "refunded") await store.updateOrder({ ...order, status: "refunded", paymentState: "refunded", updatedAt: new Date().toISOString() });
    return pay.stop;
  }
  const pkg = pay.payment.package ?? order.package ?? "basic";
  const def = CATALOG[pkg];

  if (order.status === "processing" && Date.now() - Date.parse(order.updatedAt) > STALE_MS) await store.transitionOrder(orderId, ["processing"], "analysis_failed");
  const claimed = await store.transitionOrder(orderId, ["paid", "analysis_failed"], "processing");
  if (!claimed) return order.status === "needs_attention" ? "needs_attention" : "retry";
  order = { ...claimed, analysisAttempts: claimed.analysisAttempts + 1 };
  await store.updateOrder(order);

  try {
    if (await store.getFlag("fail_next_analysis")) { await store.setFlag("fail_next_analysis", false); throw new Error("simulated_temporary_failure"); }
    const property = await store.getProperty(order.propertyId);
    if (!property) throw new Error("property_missing");
    const listings = await store.listListings([property.id]);
    const files = await store.listFiles(order.id);
    const catalog = buildSourceCatalog(property, listings, await store.listSources(), files, order);

    let raw: AiReportT;
    let generator: Report["generator"] = "demo_rules";
    let model: string | undefined;
    if (aiAvailable()) {
      const runs = await store.listRows("ai_runs", { orderId });
      const done = runs.find((r) => r.status === "done");
      if (done) {
        raw = (done.data as { result: AiReportT }).result; // stored result: no second paid call
        model = (done.data as { model?: string }).model;
      } else {
        if (runs.some((r) => r.status === "started")) return attention(order, "ai_outcome_unknown");
        if (runs.length >= def.limits.maxAiCalls) return attention(order, "ai_call_limit");
        const run = row({ orderId, ownerId: order.ownerId, uniq: `ai:${orderId}:${runs.length + 1}`, status: "started", data: { package: pkg, maxOutputTokens: def.limits.maxOutputTokens } });
        if (!(await store.insertRow("ai_runs", run))) return "retry";
        let res;
        try {
          res = await withPaidWork(orderId, () => aiAnalyze(orderId, { property, needs: order!.needs, catalog, files, maxOutputTokens: def.limits.maxOutputTokens }));
        } catch (e) {
          const msg = e instanceof Error ? e.message : "";
          // A definite answer from the provider (refusal, bad output, 4xx) may be retried within the limit;
          // anything else (timeout, dropped connection, 5xx) leaves the run "started" = outcome unknown.
          const definite = /^ai_(refusal|truncated|invalid_output|not_configured)/.test(msg) || /\b4\d\d\b/.test(msg);
          if (definite) { await store.updateRow("ai_runs", { ...run, status: "failed", data: { ...run.data, error: msg.slice(0, 40) } }); throw e; }
          return attention(order, "ai_outcome_unknown");
        }
        const cents = aiCostCents(res.usage);
        await store.updateRow("ai_runs", { ...run, status: "done", data: { ...run.data, result: res.report, model: res.model, usage: res.usage, costCents: cents } });
        await cost(orderId, "ai", cents, { model: res.model, inputTokens: res.usage?.inputTokens ?? null, outputTokens: res.usage?.outputTokens ?? null });
        if (cents !== null && cents > def.limits.maxCostCents) await serviceTask(orderId, order.ownerId, "ai_cost_over_limit");
        raw = res.report; model = res.model;
      }
      generator = "claude";
    } else {
      raw = demoAnalyze(property, listings, files, order.needs, catalog, order.declaredAreaNet);
    }

    const guarded = applyGuards(raw, catalog, property);
    const report: Report = {
      id: newId("rep"), orderId: order.id, ownerId: order.ownerId, propertyId: property.id, generator, model, ...guarded,
      scopeNotes: [...guarded.scopeNotes, ...order.readiness.limitations], createdAt: new Date().toISOString(),
      package: pkg, version: 1, extras: buildExtras(pkg, order, property, listings, guarded.sections),
    };
    await store.insertReportIfAbsent(report);
    return finish(order, "created");
  } catch (e) {
    // Log only a short code — never document contents or personal data.
    const code = e instanceof Error ? e.message.slice(0, 60).replace(/[^\w:-]/g, "_") : "unknown";
    console.error(`[report] order=${order.id} failed code=${code}`);
    const cur = await store.getOrder(order.id);
    if (cur) await store.updateOrder({ ...cur, status: "analysis_failed", lastErrorCode: code, updatedAt: new Date().toISOString() });
    return "retry";
  }
}

/** After the report exists: Premium waits for the architect, the rest is published. Repeatable. */
async function finish(order: Order, result: "created" | "exists"): Promise<ProcessResult> {
  const store = await getStore();
  const pkg = order.package ?? "basic";
  if (pkg === "premium") {
    const review = await store.getRowByUniq("expert_reviews", `review:${order.id}`);
    if (!review) {
      const expert = (await store.listAccounts()).find((a) => a.role === "expert" && !a.deletedAt);
      await store.insertRow("expert_reviews", row({ orderId: order.id, ownerId: order.ownerId, uniq: `review:${order.id}`, status: "assigned", data: { expertId: expert?.id ?? null, opinion: "" } }));
    }
    if (review?.status !== "approved") {
      await store.transitionOrder(order.id, ["processing", "paid", "analysis_failed"], "expert_review");
      return result;
    }
  }
  await publish(order.id);
  return result;
}

export async function publish(orderId: string) {
  const store = await getStore();
  const o = await store.transitionOrder(orderId, ["processing", "paid", "analysis_failed", "expert_review"], "report_ready");
  if (!o) return;
  await activity("report_ready", { ownerId: o.ownerId, orderId, pkg: o.package, test: o.test });
  await crmEvent("imot_report_ready", { ownerId: o.ownerId, orderId, pkg: o.package });
  await enqueue("notify_ready", `notify:${orderId}`, { orderId }, { orderId, ownerId: o.ownerId });
}

/** Kept for the retry button: queue the job again; the worker decides what is safe. */
export async function requeueAnalysis(orderId: string, ownerId: string) {
  const store = await getStore();
  const job = await store.getRowByUniq("jobs", `analyze:${orderId}`);
  if (!job) return enqueue("analyze_order", `analyze:${orderId}`, { orderId }, { orderId, ownerId });
  if (job.status !== "running") await store.updateRow("jobs", { ...job, status: "queued", data: { ...job.data, runAfter: new Date().toISOString() } });
  return true;
}
export { config };
