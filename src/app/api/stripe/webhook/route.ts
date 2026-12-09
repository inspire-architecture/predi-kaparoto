import { after, type NextRequest } from "next/server";
import Stripe from "stripe";
import { config } from "@/lib/config";
import { handleStripeEvent } from "@/lib/payments";
import { fail, json } from "@/lib/http";

/**
 * Stripe → server. The signature is verified on the raw body; only then is the
 * event trusted. Duplicate deliveries are acknowledged without side effects.
 */
export async function POST(req: NextRequest) {
  const secret = config.stripeWebhookSecret;
  if (!secret) return fail("webhook not configured", 503);
  const sig = req.headers.get("stripe-signature");
  if (!sig) return fail("missing signature", 400);
  const raw = await req.text();
  let event: Stripe.Event;
  try {
    // constructEvent is local HMAC verification; no API key is used here.
    event = Stripe.webhooks.constructEvent(raw, sig, secret);
  } catch {
    return fail("invalid signature", 400);
  }
  const res = await handleStripeEvent(event);
  if ("followUp" in res && res.followUp) after(res.followUp);
  return json({ received: true, outcome: res.outcome });
}
