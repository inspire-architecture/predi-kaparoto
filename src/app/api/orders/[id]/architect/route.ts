import type { NextRequest } from "next/server";
import { getStore } from "@/lib/store";
import { getOwnedOrder } from "@/lib/access";
import { currentOwnerId, newId } from "@/lib/session";
import { startCheckout } from "@/lib/payments";
import { currentAccount } from "@/lib/auth";
import { findForbiddenPersonalData } from "@/lib/pii";
import { fail, json, sameOrigin } from "@/lib/http";

/** Architect review add-on: only after a report exists and with a concrete question. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const { id } = await ctx.params;
  const account = await currentAccount();
  if (!account) return json({ error: "Влез с имейл, за да платиш.", login: `/login?next=/orders/${id}` }, 401);
  const order = await getOwnedOrder(id, await currentOwnerId());
  if (!order) return fail("Не е намерено", 404);
  if (order.status !== "report_ready") return fail("Добавката е налична след готов доклад");
  const body = await req.json().catch(() => ({}));
  const question = typeof body.question === "string" ? body.question.trim().slice(0, 600) : "";
  if (question.length < 10) return fail("Опиши конкретния въпрос към архитекта (поне едно изречение).");
  const pii = findForbiddenPersonalData(question);
  if (pii) return fail(pii);
  const store = await getStore();
  const existing = await store.getArchitectRequest(order.id);
  if (existing && existing.status !== "awaiting_payment") return fail("Прегледът вече е заявен");
  await store.upsertArchitectRequest({
    id: existing?.id ?? newId("arc"), orderId: order.id, ownerId: order.ownerId, question, status: "awaiting_payment",
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  });
  const pays = await store.listPayments(order.id);
  if (pays.some((p) => p.kind === "architect" && p.status === "paid")) return fail("Вече е платено");
  try {
    const { url } = await startCheckout(order, "architect", account.email);
    return json({ url });
  } catch {
    return fail("Плащането не може да започне в момента.", 503);
  }
}
