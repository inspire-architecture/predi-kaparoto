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
