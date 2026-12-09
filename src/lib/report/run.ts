import "server-only";
import { config } from "../config";
import { getStore } from "../store";
import { newId } from "../session";
import type { Report } from "../types";
import { buildSourceCatalog } from "./sources";
import { demoAnalyze } from "./demo";
import { applyGuards } from "./guards";

/**
 * Generates the report for a paid order. Safe to call repeatedly:
 * - only one run can hold the "processing" state,
 * - a report is unique per order,
 * - a failure leaves the paid order retryable without a new payment.
 */
export async function generateReport(orderId: string): Promise<"created" | "exists" | "busy" | "failed"> {
  const store = await getStore();
  if (await store.getReportByOrder(orderId)) return "exists";
  const claimed = await store.transitionOrder(orderId, ["paid", "analysis_failed"], "processing");
  if (!claimed) return "busy";
  const order = { ...claimed, analysisAttempts: claimed.analysisAttempts + 1 };
  await store.updateOrder(order);

  try {
    if (await store.getFlag("fail_next_analysis")) {
      await store.setFlag("fail_next_analysis", false);
      throw new Error("simulated_temporary_failure");
    }
    const property = await store.getProperty(order.propertyId);
    if (!property) throw new Error("property_missing");
    const listings = await store.listListings([property.id]);
    const sources = await store.listSources();
    const files = await store.listFiles(order.id);
    const catalog = buildSourceCatalog(property, listings, sources, files, order);

    let raw;
    let generator: Report["generator"] = "demo_rules";
    let model: string | undefined;
    const ai = config.anthropic;
    if (ai) {
      const { claudeAnalyze } = await import("./claude");
      const res = await claudeAnalyze({ model: ai.model, property, needs: order.needs, catalog, files });
      raw = res.report;
      generator = "claude";
      model = res.model;
    } else {
      raw = demoAnalyze(property, listings, files, order.needs, catalog, order.declaredAreaNet);
    }
    const guarded = applyGuards(raw, catalog, property);
    const report: Report = {
      id: newId("rep"),
      orderId: order.id,
      ownerId: order.ownerId,
      propertyId: property.id,
      generator,
      model,
      ...guarded,
      scopeNotes: [...guarded.scopeNotes, ...order.readiness.limitations],
      createdAt: new Date().toISOString(),
    };
    await store.insertReportIfAbsent(report);
    await store.transitionOrder(order.id, ["processing"], "report_ready");
    return "created";
  } catch (e) {
    // Log only a short code — never document contents or personal data.
    const code = e instanceof Error ? e.message.slice(0, 60).replace(/[^\w:-]/g, "_") : "unknown";
    console.error(`[report] order=${order.id} failed code=${code}`);
    const cur = await store.getOrder(order.id);
    if (cur) await store.updateOrder({ ...cur, status: "analysis_failed", lastErrorCode: code, updatedAt: new Date().toISOString() });
    return "failed";
  }
}
