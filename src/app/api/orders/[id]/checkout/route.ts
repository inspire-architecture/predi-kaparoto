import type { NextRequest } from "next/server";
import { getStore } from "@/lib/store";
import { getOwnedOrder } from "@/lib/access";
import { currentOwnerId } from "@/lib/session";
import { CheckoutError, startCheckout } from "@/lib/payments";
import { currentAccount } from "@/lib/auth";
import { fail, json, sameOrigin } from "@/lib/http";

/** The buyer sends only the package name. Price, input and ownership are decided here. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const { id } = await ctx.params;
  const account = await currentAccount();
  if (!account) return json({ error: "Влез, за да платиш. Черновата ти остава запазена.", login: `/login?next=/orders/${id}` }, 401);
  if (await (await getStore()).hitRateLimit(`checkout:${account.id}`, 600, 15)) return fail("Твърде много опити. Опитай след малко.", 429);
  const order = await getOwnedOrder(id, await currentOwnerId());
  if (!order) return fail("Не е намерено", 404);
  const body = await req.json().catch(() => ({}));
  try {
    const { url } = await startCheckout(order, body.package, account.email);
    return json({ url });
  } catch (e) {
    if (e instanceof CheckoutError) return fail(e.message, e.code === "payments_unavailable" || e.code === "sales_blocked" ? 503 : 400);
    console.error("[checkout] failed", e instanceof Error ? e.message.slice(0, 60).replace(/[^\w:-]/g, "_") : "unknown");
    return fail("Плащането не може да започне в момента.", 503);
  }
}
