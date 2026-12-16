import type { NextRequest } from "next/server";
import { getOwnedOrder } from "@/lib/access";
import { currentOwnerId } from "@/lib/session";
import { requeueAnalysis } from "@/lib/report/run";
import { runJobs } from "@/lib/jobs";
import { fail, json, sameOrigin } from "@/lib/http";

/** Queue the analysis again for a paid order after a temporary failure. No new payment; the worker re-checks everything. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const { id } = await ctx.params;
  const order = await getOwnedOrder(id, await currentOwnerId());
  if (!order) return fail("Не е намерено", 404);
  if (order.status !== "analysis_failed" && order.status !== "paid") return fail("Няма какво да се обработва повторно");
  await requeueAnalysis(order.id, order.ownerId);
  await runJobs({ limit: 2, budgetMs: 20_000 }).catch(() => undefined);
  return json({ ok: true });
}
