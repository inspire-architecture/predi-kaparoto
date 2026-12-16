import "server-only";
import { getStore } from "./store";
import { row } from "./ops";
import { crmEvent } from "./crm/outbox";

export const CONSENT_TEXT_VERSION = "2026-12-v1";
export const TERMS_VERSION = "2026-12-v1";
export type Channel = "email" | "sms";
export const CONSENT_TEXT: Record<Channel, string> = {
  email: "Искам да получавам оферти по имейл",
  sms: "Искам да получавам оферти по SMS",
};

/** Appends to the consent history. The latest event per channel is the current state. */
export async function recordConsent(userId: string, channel: Channel, granted: boolean, source: "registration" | "settings" | "ghl" | "reconcile") {
  const store = await getStore();
  const cur = await currentConsent(userId);
  if (cur[channel].known && cur[channel].granted === granted) return false;
  // A refusal that came from the CRM (DND) is never lifted by registering again.
  if (granted && source === "registration" && cur[channel].known && !cur[channel].granted) return false;
  await store.insertRow("consent_events", row({ ownerId: userId, status: channel, data: { granted, source, textVersion: CONSENT_TEXT_VERSION, text: CONSENT_TEXT[channel] } }));
  await crmEvent("consent", { ownerId: userId, once: false });
  return true;
}

export async function currentConsent(userId: string): Promise<Record<Channel, { known: boolean; granted: boolean; at: string | null; source: string | null }>> {
  const rows = await (await getStore()).listRows("consent_events", { ownerId: userId });
  const pick = (c: Channel) => {
    const r = rows.find((x) => x.status === c); // listRows is newest first
    return r ? { known: true, granted: (r.data as { granted: boolean }).granted === true, at: r.createdAt, source: (r.data as { source: string }).source } : { known: false, granted: false, at: null, source: null };
  };
  return { email: pick("email"), sms: pick("sms") };
}
