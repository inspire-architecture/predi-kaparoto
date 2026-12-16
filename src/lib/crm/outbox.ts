import "server-only";
import { getStore } from "../store";
import { enqueue, row } from "../ops";

export type CrmEventName = "user_registered" | "imot_draft" | "imot_checkout" | "imot_paid" | "imot_report_ready" | "imot_refunded" | "consent";

/**
 * Queues a CRM event. It only writes to our own outbox: a CRM outage can
 * never block a registration, an order or a report. Events for visitors
 * without an account are not queued (there is no contact to sync).
 */
export async function crmEvent(event: CrmEventName, a: { ownerId: string; orderId?: string; pkg?: string; once?: boolean }) {
  try {
    const store = await getStore();
    if (!(await store.getAccount(a.ownerId))) return;
    const uniq = a.once === false ? null : `${event}:${a.orderId ?? a.ownerId}`;
    const r = row({ ownerId: a.ownerId, orderId: a.orderId ?? null, uniq, status: "pending", data: { event, package: a.pkg ?? null } });
    if (await store.insertRow("crm_outbox", r)) await enqueue("crm_sync", `crm:${r.id}`, { outboxId: r.id }, { ownerId: a.ownerId, orderId: a.orderId });
  } catch (e) {
    console.error(`[crm] outbox_write_failed code=${e instanceof Error ? e.message.slice(0, 40).replace(/[^\w:-]/g, "_") : "unknown"}`);
  }
}
