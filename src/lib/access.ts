import "server-only";
import { getStore } from "./store";
import type { Order, Property } from "./types";

/** Returns the order only to its owner. Anyone else gets null (rendered as 404, no hint it exists). */
export async function getOwnedOrder(orderId: string, ownerId: string | null): Promise<Order | null> {
  if (!ownerId) return null;
  const o = await (await getStore()).getOrder(orderId);
  return o && o.ownerId === ownerId ? o : null;
}

/** Public properties are visible to all; manually added ones only to their owner. */
export async function getVisibleProperty(id: string, ownerId: string | null): Promise<Property | null> {
  const p = await (await getStore()).getProperty(id);
  if (!p) return null;
  if (p.ownerId && p.ownerId !== ownerId) return null;
  return p;
}

/**
 * Who may read an order's files and report besides the owner: the expert the
 * case is assigned to, and admins. Checked on the server for every request.
 */
export async function canReadOrderAs(order: Order, actorId: string | null): Promise<"owner" | "expert" | "admin" | null> {
  if (!actorId) return null;
  if (order.ownerId === actorId) return "owner";
  const store = await getStore();
  const actor = await store.getAccount(actorId);
  if (!actor || actor.deletedAt) return null;
  if (actor.role === "admin") return "admin";
  if (actor.role === "expert") {
    const r = await store.getRowByUniq("expert_reviews", `review:${order.id}`);
    if (r && (r.data as { expertId?: string }).expertId === actor.id) return "expert";
  }
  return null;
}
