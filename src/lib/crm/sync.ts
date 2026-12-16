import "server-only";
import { getStore } from "../store";
import { row, type Row } from "../ops";
import { currentConsent, recordConsent } from "../consent";
import { GhlError, ghlClient } from "./ghl";

const STAGE_TAGS = ["imot_draft", "imot_checkout", "imot_paid", "imot_report_ready", "imot_refunded"];
export const MAX_CRM_ATTEMPTS = 5;

/**
 * Sends one outbox event to the CRM. Order of writes: fields first, tag after,
 * so a workflow triggered by the tag always sees the fields. Stage tags are
 * removed and added again, because a tag that is already there starts nothing.
 * Returns "retry" for 429/temporary errors; the job layer backs off.
 */
export async function syncOutboxRow(id: string): Promise<"done" | "retry" | "stopped"> {
  const store = await getStore();
  const ob = await store.getRow("crm_outbox", id);
  if (!ob || ob.status === "sent") return "done";
  const set = (status: string, patch: Record<string, unknown> = {}) => store.updateRow("crm_outbox", { ...ob, status, data: { ...ob.data, ...patch, lastAttemptAt: new Date().toISOString() } });
  const g = ghlClient();
  if (!g) { await set("disabled"); return "stopped"; }
  const account = ob.ownerId ? await store.getAccount(ob.ownerId) : null;
  if (!account || account.deletedAt) { await set("skipped", { reason: "no_account" }); return "stopped"; }
  const event = (ob.data as { event: string }).event;
  const attempts = ((ob.data as { attempts?: number }).attempts ?? 0) + 1;
  try {
    const mapUniq = `user:${account.id}`;
    let map = await store.getRowByUniq("crm_contacts", mapUniq);
    if (map?.status === "conflict") { await set("conflict"); return "stopped"; }
    const existing = await g.client.findByEmail(account.email);
    const foreign = existing && existing.customFields.external_user_id && existing.customFields.external_user_id !== account.id;
    const moved = existing && map && (map.data as { contactId?: string }).contactId && existing.id !== (map.data as { contactId: string }).contactId;
    if (foreign || moved) {
      // Two different people or two different contacts: a human decides, we merge nothing.
      const data = { contactId: existing!.id, email: account.email, reason: foreign ? "external_user_id_differs" : "contact_id_changed" };
      if (map) await store.updateRow("crm_contacts", { ...map, status: "conflict", data: { ...map.data, ...data } });
      else await store.insertRow("crm_contacts", row({ ownerId: account.id, uniq: mapUniq, status: "conflict", data }));
      await set("conflict");
      return "stopped";
    }
    // DND set in the CRM wins: record it here, never push it back off.
    if (existing) {
      if (existing.dndChannels.email) await recordConsent(account.id, "email", false, "ghl");
      if (existing.dndChannels.sms) await recordConsent(account.id, "sms", false, "ghl");
    }
    const consent = await currentConsent(account.id);
    const fields: Record<string, string> = {
      external_user_id: account.id, source: "imot", registered_at: account.createdAt,
      email_opt_in: consent.email.granted ? "yes" : "no", sms_opt_in: consent.sms.granted ? "yes" : "no",
    };
    if (STAGE_TAGS.includes(event)) {
      fields.last_stage = event;
      if ((ob.data as { package?: string }).package) fields.last_package = (ob.data as { package: string }).package;
      if (ob.orderId) fields.last_order_id = ob.orderId;
    }
    const up = await g.client.upsert({ email: account.email, ...(consent.sms.granted && account.phone ? { phone: account.phone } : {}), fields });
    const first = !map;
    if (!map) {
      map = row({ ownerId: account.id, uniq: mapUniq, status: "linked", data: { contactId: up.contactId, email: account.email, mock: g.mock } });
      await store.insertRow("crm_contacts", map);
    }
    const tagged = (map.data as { registeredTag?: boolean }).registeredTag === true;
    if (!tagged) await g.client.addTags(up.contactId, ["imot_registered"]);
    if (STAGE_TAGS.includes(event)) {
      await g.client.removeTags(up.contactId, [event]);
      await g.client.addTags(up.contactId, [event]);
    }
    await store.updateRow("crm_contacts", { ...map, status: "linked", data: { ...map.data, contactId: up.contactId, registeredTag: true, lastSyncAt: new Date().toISOString(), lastEvent: event, createdByUs: first ? up.isNew : (map.data as { createdByUs?: boolean }).createdByUs } });
    await set("sent", { attempts, sentAt: new Date().toISOString(), mock: g.mock });
    return "done";
  } catch (e) {
    const retryable = e instanceof GhlError ? e.retryable : true;
    const code = e instanceof GhlError ? e.status : 0;
    if (retryable && attempts < MAX_CRM_ATTEMPTS) { await set("pending", { attempts, lastError: code }); return "retry"; }
    await set(retryable ? "dead" : "failed", { attempts, lastError: code });
    return "stopped";
  }
}

/** Safety net: accounts that never got their user_registered event, and DND set in the CRM. */
export async function reconcileCrm(): Promise<{ queued: number; dndApplied: number }> {
  const store = await getStore();
  const { crmEvent } = await import("./outbox");
  let queued = 0, dndApplied = 0;
  for (const a of await store.listAccounts()) {
    if (a.deletedAt) continue;
    if (!(await store.getRowByUniq("crm_outbox", `user_registered:${a.id}`))) { await crmEvent("user_registered", { ownerId: a.id }); queued++; }
  }
  const g = ghlClient();
  if (g) for (const m of await store.listRows("crm_contacts", { status: "linked", limit: 500 })) {
    try {
      const c = await g.client.getContact((m.data as { contactId: string }).contactId);
      if (!c || !m.ownerId) continue;
      if (c.dndChannels.email && (await recordConsent(m.ownerId, "email", false, "reconcile"))) dndApplied++;
      if (c.dndChannels.sms && (await recordConsent(m.ownerId, "sms", false, "reconcile"))) dndApplied++;
    } catch { break; } // CRM unavailable: try again at the next run
  }
  return { queued, dndApplied };
}
export type { Row };
