import type { NextRequest } from "next/server";
import Stripe from "stripe";
import { config } from "@/lib/config";
import { handleStripeEvent } from "@/lib/payments";
import { runJobs } from "@/lib/jobs";
import { fail, json } from "@/lib/http";

export const maxDuration = 60;

/**
 * Stripe → server. The signature is verified on the raw body. A confirmed
 * payment is recorded together with its job in one transaction, so a crash
 * after this response loses nothing: the queue still holds the work.
 */
export async function POST(req: NextRequest) {
  const secret = config.stripeWebhookSecret;
  if (!secret) return fail("webhook not configured", 503);
  const sig = req.headers.get("stripe-signature");
  if (!sig) return fail("missing signature", 400);
  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = Stripe.webhooks.constructEvent(raw, sig, secret); // local HMAC check, no API key involved
  } catch {
    return fail("invalid signature", 400);
  }
  const res = await handleStripeEvent(event);
  // Start the work within this request when there is time; cron picks it up otherwise.
  if (res.outcome === "first") await runJobs({ limit: 2, budgetMs: 40_000 }).catch(() => undefined);
  return json({ received: true, outcome: res.outcome });
}
