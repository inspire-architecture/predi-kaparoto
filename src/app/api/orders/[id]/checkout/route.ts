import type { NextRequest } from "next/server";
import { getStore } from "@/lib/store";
import { getOwnedOrder } from "@/lib/access";
import { currentOwnerId } from "@/lib/session";
import { startCheckout } from "@/lib/payments";
import { currentAccount } from "@/lib/auth";
import { fail, json, sameOrigin } from "@/lib/http";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const { id } = await ctx.params;
  const account = await currentAccount();
  if (!account) return json({ error: "Влез с имейл, за да платиш.", login: `/login?next=/orders/${id}` }, 401);
  const order = await getOwnedOrder(id, await currentOwnerId());
  if (!order) return fail("Не е намерено", 404);
  if (order.status !== "awaiting_payment" || !order.readiness.ready) return fail("Поръчката не очаква плащане");
  const pays = await (await getStore()).listPayments(order.id);
  if (pays.some((p) => p.kind === "report" && p.status === "paid")) return fail("Вече е платено");
  try {
    const { url } = await startCheckout(order, "report", account.email);
    return json({ url });
  } catch (e) {
    console.error("[checkout] failed", e instanceof Error ? e.message.slice(0, 80) : "unknown");
    return fail("Плащането не може да започне в момента.", 503);
  }
}
