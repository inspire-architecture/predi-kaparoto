import type { NextRequest } from "next/server";
import { config } from "@/lib/config";
import { getStore } from "@/lib/store";
import { currentOwnerId } from "@/lib/session";
import { confirmFromSession } from "@/lib/payments";
import { runJobs } from "@/lib/jobs";
import { fail, json, sameOrigin } from "@/lib/http";

/**
 * LOCAL MOCK ONLY. Off whenever a Stripe key is set, and off in a production
 * build unless a demo is switched on explicitly. It goes through the same
 * confirmation path as the real webhook; the event id is stable per payment,
 * so pressing the button twice is a duplicate event.
 */
export async function POST(req: NextRequest) {
  if (!config.simulationAllowed) return fail("Симулацията е изключена", 404);
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const { paymentId, eventSuffix } = await req.json().catch(() => ({}));
  const owner = await currentOwnerId();
  const payment = typeof paymentId === "string" ? await (await getStore()).getPayment(paymentId) : null;
  if (!payment || payment.ownerId !== owner || payment.provider !== "simulated") return fail("Не е намерено", 404);
  const eventId = `sim_evt_${payment.id}${typeof eventSuffix === "string" ? `_${eventSuffix.slice(0, 20)}` : ""}`;
  const res = await confirmFromSession(`sim_${payment.id}`, eventId, "simulated");
  if (res.outcome === "first") await runJobs({ limit: 2, budgetMs: 20_000 }).catch(() => undefined);
  return json({ outcome: res.outcome, orderId: payment.orderId });
}
