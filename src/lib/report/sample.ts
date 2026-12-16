import "server-only";
import { getStore } from "../store";
import type { Order, Report } from "../types";
import { buildSourceCatalog } from "./sources";
import { demoAnalyze } from "./demo";
import { applyGuards } from "./guards";
import { buildExtras } from "./extras";

export const SAMPLE_PROPERTY_ID = "p01";

/**
 * A sample analysis of a demo property, built on the fly with the same rules
 * and guards as a paid report. Nothing is stored or charged; it is always the
 * rule-based generator, so it is labelled as an example.
 */
export async function buildSampleReport(): Promise<{ report: Report; title: string; priceEur: number | null; areaNet: number | null } | null> {
  const store = await getStore();
  const property = await store.getProperty(SAMPLE_PROPERTY_ID);
  if (!property || !property.demo) return null;
  const listings = await store.listListings([property.id]);
  const sources = await store.listSources();
  const now = new Date().toISOString();
  const order: Order = {
    id: "sample", ownerId: "sample", propertyId: property.id, status: "report_ready",
    needs: { mustHave: ["2 отделни спални"], niceToHave: ["Място за бюро"], notes: "", architectQuestion: "" },
    cadastralId: property.cadastralId, declaredAreaNet: null, fileIds: [],
    context: { purpose: "home", totalBudgetEur: null, renovation: null },
    readiness: { ready: true, missing: [], limitations: ["Примерен анализ на демо имот — не е реален имот."], checkedAt: now },
    analysisAttempts: 1, createdAt: now, updatedAt: now,
  };
  const catalog = buildSourceCatalog(property, listings, sources, [], order);
  const guarded = applyGuards(demoAnalyze(property, listings, [], order.needs, catalog, null), catalog, property);
  const active = listings.filter((l) => l.status === "active").map((l) => l.priceEur);
  return {
    title: property.title,
    priceEur: active.length ? Math.min(...active) : null,
    areaNet: property.areaNet,
    report: {
      id: "sample", orderId: "sample", ownerId: "sample", propertyId: property.id, generator: "demo_rules",
      package: "pro", version: 1, extras: buildExtras("pro", order, property, listings, guarded.sections),
      ...guarded, scopeNotes: [...guarded.scopeNotes, ...order.readiness.limitations], createdAt: now,
    },
  };
}
