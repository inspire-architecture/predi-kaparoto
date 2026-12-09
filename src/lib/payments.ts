import "server-only";
import Stripe from "stripe";
import { config, PRICES } from "./config";
import { getStore } from "./store";
import { newId } from "./session";
import { track } from "./analytics";
import { generateReport } from "./report/run";
import type { Order, Payment, PaymentKind } from "./types";

export function stripeClient() {
  const s = config.stripe;
  if (!s) return null;
  return new Stripe(s.key);
}

/** Creates a pending payment and returns where to send the buyer. */
export async function startCheckout(order: Order, kind: PaymentKind, customerEmail?: string): Promise<{ url: string; payment: Payment }> {
  const store = await getStore();
  const amountCents = kind === "report" ? PRICES.reportCents : PRICES.architectAddonCents;
  const stripe = stripeClient();
  if (!stripe && !config.simulationAllowed) throw new Error("payments_unavailable");
  const payment: Payment = {
    id: newId("pay"),
    orderId: order.id,
    ownerId: order.ownerId,
    kind,
    amountCents,
    currency: "eur",
    provider: stripe ? "stripe_test" : "simulated",
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  if (!stripe) {
    await store.insertPayment(payment);
    return { url: `/pay/simulated/${payment.id}`, payment };
  }
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "eur",
        unit_amount: amountCents,
        product_data: {
          name: kind === "report" ? "Доклад „Преди капарото“ (пилот)" : "Преглед от архитект (добавка към доклада)",
        },
      },
    }],
    // Only opaque ids go to Stripe: no addresses, needs or documents.
    metadata: { payment_id: payment.id, order_id: order.id, kind },
    client_reference_id: payment.id,
    // The buyer's login email, so Stripe can send its own receipt.
    ...(customerEmail ? { customer_email: customerEmail } : {}),
    success_url: `${config.appUrl}/orders/${order.id}?paid=1`,
    cancel_url: `${config.appUrl}/orders/${order.id}?cancelled=1`,
  });
  payment.providerRef = session.id;
  await store.insertPayment(payment);
  return { url: session.url!, payment };
}

export type FulfillResult = { outcome: Awaited<ReturnType<Awaited<ReturnType<typeof getStore>>["claimPayment"]>>; followUp?: () => Promise<unknown> };

/**
 * Single entry point for confirmed payments (Stripe webhook or local simulation).
 * Idempotent: a repeated event or a second event for the same payment does nothing.
 */
export async function fulfillPayment(paymentId: string, eventId: string): Promise<FulfillResult> {
  const store = await getStore();
  const outcome = await store.claimPayment(paymentId, eventId);
  if (outcome !== "first") return { outcome };
  const payment = (await store.getPayment(paymentId))!;
  if (payment.kind === "report") {
    await store.transitionOrder(payment.orderId, ["awaiting_payment"], "paid");
    await track("report_paid");
    return { outcome, followUp: () => generateReport(payment.orderId) };
  }
  const existing = await store.getArchitectRequest(payment.orderId);
  if (existing) await store.upsertArchitectRequest({ ...existing, status: "queued" });
  await track("architect_requested");
  return { outcome };
}

/** Validates a verified Stripe event against our own payment record before fulfilling. */
export async function handleStripeEvent(event: Stripe.Event): Promise<FulfillResult | { outcome: "ignored"; reason: string }> {
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") {
    return { outcome: "ignored", reason: "event_type" };
  }
  if (event.livemode) return { outcome: "ignored", reason: "livemode_not_allowed" };
  const session = event.data.object as Stripe.Checkout.Session;
  if (session.payment_status !== "paid") return { outcome: "ignored", reason: "not_paid" };
  const paymentId = session.metadata?.payment_id;
  if (!paymentId) return { outcome: "ignored", reason: "no_payment_id" };
  const payment = await (await getStore()).getPayment(paymentId);
  if (!payment) return { outcome: "ignored", reason: "unknown_payment" };
  if (payment.provider !== "stripe_test" || session.amount_total !== payment.amountCents || session.currency !== "eur") {
    return { outcome: "ignored", reason: "mismatch" };
  }
  if (payment.providerRef && payment.providerRef !== session.id) return { outcome: "ignored", reason: "session_mismatch" };
  return fulfillPayment(paymentId, event.id);
}
