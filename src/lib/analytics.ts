import "server-only";
import type { AnalyticsName } from "./types";
import { getStore } from "./store";

export const ANALYTICS_NAMES: AnalyticsName[] = ["search", "property_saved", "check_started", "report_paid", "architect_requested"];

/**
 * Step counters only: event name + hour. No user id, IP, user agent,
 * search values, property ids or free text.
 */
export async function track(name: AnalyticsName) {
  try {
    const at = new Date();
    at.setMinutes(0, 0, 0);
    await (await getStore()).insertAnalytics({ name, at: at.toISOString() });
  } catch {
    // analytics must never break the product flow
  }
}
