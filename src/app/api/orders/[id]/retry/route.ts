import { after, type NextRequest } from "next/server";
import { getOwnedOrder } from "@/lib/access";
import { currentOwnerId } from "@/lib/session";
import { generateReport } from "@/lib/report/run";
import { fail, json, sameOrigin } from "@/lib/http";

/** Re-run analysis for a paid order after a temporary failure. No new payment. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const { id } = await ctx.params;
  const order = await getOwnedOrder(id, await currentOwnerId());
  if (!order) return fail("Не е намерено", 404);
  if (order.status !== "analysis_failed" && order.status !== "paid") return fail("Няма какво да се обработва повторно");
  after(() => generateReport(order.id));
  return json({ ok: true });
}
