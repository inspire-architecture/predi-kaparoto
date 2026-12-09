import { after, type NextRequest } from "next/server";
import { config } from "@/lib/config";
import { getStore } from "@/lib/store";
import { currentOwnerId } from "@/lib/session";
import { fulfillPayment } from "@/lib/payments";
import { fail, json, sameOrigin } from "@/lib/http";

/**
 * LOCAL DEMO ONLY. Disabled whenever a Stripe key is configured.
 * Uses the same fulfilment path as the real webhook; the event id is stable
 * per payment, so pressing the button twice is a duplicate event.
 */
export async function POST(req: NextRequest) {
  if (!config.simulationAllowed) return fail("Симулацията е изключена", 404);
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const { paymentId, eventSuffix } = await req.json().catch(() => ({}));
  const owner = await currentOwnerId();
  const payment = typeof paymentId === "string" ? await (await getStore()).getPayment(paymentId) : null;
  if (!payment || payment.ownerId !== owner || payment.provider !== "simulated") return fail("Не е намерено", 404);
  const eventId = `sim_evt_${payment.id}${typeof eventSuffix === "string" ? `_${eventSuffix.slice(0, 20)}` : ""}`;
  const res = await fulfillPayment(payment.id, eventId);
  if (res.followUp) after(res.followUp);
  return json({ outcome: res.outcome, orderId: payment.orderId });
}
