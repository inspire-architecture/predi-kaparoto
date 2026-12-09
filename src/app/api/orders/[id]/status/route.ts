import type { NextRequest } from "next/server";
import { getOwnedOrder } from "@/lib/access";
import { currentOwnerId } from "@/lib/session";
import { fail, json } from "@/lib/http";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const order = await getOwnedOrder(id, await currentOwnerId());
  if (!order) return fail("Не е намерено", 404);
  return json({ status: order.status });
}
