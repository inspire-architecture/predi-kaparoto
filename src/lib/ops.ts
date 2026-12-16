import "server-only";
import crypto from "node:crypto";
import { getStore } from "./store";
import type { Row, RowTable } from "./types";

export const uuid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();

export function row(p: Partial<Row> & { data: Record<string, unknown> }): Row {
  return { id: uuid(), createdAt: nowIso(), ...p };
}

/** Funnel step for one user. Names only — no URLs, typed text or file contents. */
export type ActivityName = "user_registered" | "draft_created" | "data_confirmed" | "package_selected" | "checkout_started" | "paid" | "report_ready" | "report_opened";
export async function activity(name: ActivityName, a: { ownerId: string; orderId?: string; pkg?: string; source?: string; test?: boolean; once?: boolean }) {
  const store = await getStore();
  await store.insertRow("activity_events", row({
    ownerId: a.ownerId, orderId: a.orderId ?? null, status: name,
    uniq: a.once === false ? null : `${name}:${a.orderId ?? a.ownerId}`,
    data: { package: a.pkg ?? null, source: a.source ?? null, test: a.test ?? null },
  }));
}

/** Append-only record of who changed what in admin or as an expert. */
export async function audit(actor: string, action: string, target: string, detail: Record<string, unknown> = {}) {
  await (await getStore()).insertRow("audit_log", row({ status: action, data: { actor, target, ...detail } }));
}

/** A paid case a person must look at. Never asks the buyer to pay again. */
export async function serviceTask(orderId: string, ownerId: string, reason: string) {
  await (await getStore()).insertRow("service_tasks", row({ orderId, ownerId, uniq: `task:${orderId}:${reason}`, status: "open", data: { reason } }));
}

export async function cost(orderId: string, kind: "ai" | "payment_fee" | "service" | "expert", cents: number | null, detail: Record<string, unknown> = {}) {
  await (await getStore()).insertRow("cost_entries", row({ orderId, status: kind, data: { cents, known: cents !== null, ...detail } }));
}

export async function enqueue(kind: string, uniq: string, data: Record<string, unknown> = {}, o: { orderId?: string; ownerId?: string; runAfter?: string } = {}) {
  return (await getStore()).insertRow("jobs", row({ uniq, orderId: o.orderId ?? null, ownerId: o.ownerId ?? null, status: "queued", data: { kind, attempts: 0, runAfter: o.runAfter ?? nowIso(), ...data } }));
}

export type { Row, RowTable };
