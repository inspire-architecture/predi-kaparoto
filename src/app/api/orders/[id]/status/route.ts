import type { NextRequest } from "next/server";
import { getOwnedOrder } from "@/lib/access";
import { currentOwnerId } from "@/lib/session";
import { runJobs } from "@/lib/jobs";
import { fail, json } from "@/lib/http";

export const maxDuration = 60;

/**
 * Reads the server-side status. It never confirms a payment. While the buyer
 * waits, it also lets due jobs run, so a queued analysis does not depend on
 * the next cron tick.
 */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const owner = await currentOwnerId();
  let order = await getOwnedOrder(id, owner);
  if (!order) return fail("Не е намерено", 404);
  if (order.status === "paid" || order.status === "analysis_failed") {
    await runJobs({ limit: 2, budgetMs: 25_000 }).catch(() => undefined);
    order = (await getOwnedOrder(id, owner)) ?? order;
  }
  return json({ status: order.status, paymentState: order.paymentState ?? "none" });
}
