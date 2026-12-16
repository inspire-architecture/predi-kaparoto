import "server-only";
import crypto from "node:crypto";
import Stripe from "stripe";
import { config } from "./config";
import { CATALOG, PRICE_VERSION, isPackageId } from "./catalog";
import { getStore } from "./store";
import { track } from "./analytics";
import { activity } from "./ops";
import { crmEvent } from "./crm/outbox";
import { salesBlockers } from "./configCheck";
import type { Order, Payment } from "./types";

/** What we need from a payment provider. Stripe in test mode, the local simulation, or a mock in tests. */
export interface SessionInfo { id: string; paymentStatus: string; amountTotal: number | null; currency: string | null; livemode: boolean; orderId: string | null; paymentId: string | null; paymentIntent: string | null; priceIds: string[] }
export interface PaymentGateway {
  name: Payment["provider"];
  createSession(a: { order: Order; payment: Payment; email?: string; idempotencyKey: string }): Promise<{ id: string; url: string }>;
  retrieveSession(id: string): Promise<SessionInfo | null>;
  /** Refunded amount for a payment, asked from the provider just before paid work. null = cannot tell. */
  refundedCents(payment: Payment): Promise<number | null>;
  expireSession?(id: string): Promise<void>;
}

export function stripeClient() {
  const s = config.stripe;
  return s ? new Stripe(s.key, { maxNetworkRetries: 1 }) : null;
}

function stripeGateway(stripe: Stripe): PaymentGateway {
  return {
    name: "stripe_test",
    async createSession({ order, payment, email, idempotencyKey }) {
      const def = CATALOG[payment.package!];
      const priceId = process.env[def.stripePriceEnv];
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        line_items: [priceId
          ? { quantity: 1, price: priceId }
          : { quantity: 1, price_data: { currency: "eur", unit_amount: payment.amountCents, product_data: { name: `Анализ на имот — ${def.name}` } } }],
        // Only opaque ids go to Stripe: no addresses, needs or documents.
        metadata: { order_id: order.id, payment_id: payment.id, package: payment.package!, price_version: payment.priceVersion! },
        client_reference_id: order.id,
        ...(email ? { customer_email: email } : {}),
        success_url: `${config.appUrl}/orders/${order.id}?back=1`,
        cancel_url: `${config.appUrl}/orders/${order.id}?cancelled=1`,
      }, { idempotencyKey });
      return { id: session.id, url: session.url! };
    },
    async retrieveSession(id) {
      const s = await stripe.checkout.sessions.retrieve(id, { expand: ["line_items"] });
      return {
        id: s.id, paymentStatus: s.payment_status, amountTotal: s.amount_total, currency: s.currency, livemode: s.livemode,
        orderId: s.metadata?.order_id ?? null, paymentId: s.metadata?.payment_id ?? null,
        paymentIntent: typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id ?? null,
        priceIds: (s.line_items?.data ?? []).map((l) => l.price?.id).filter((x): x is string => !!x),
      };
    },
    async refundedCents(payment) {
      if (!payment.paymentIntent) return null;
      const pi = await stripe.paymentIntents.retrieve(payment.paymentIntent, { expand: ["latest_charge"] });
      const ch = pi.latest_charge;
      return ch && typeof ch !== "string" ? ch.amount_refunded : null;
    },
    async expireSession(id) { await stripe.checkout.sessions.expire(id).catch(() => undefined); },
  };
}

/** Local mock: the "session" is our own payment record; it becomes paid only through the simulate endpoint. */
const simulatedGateway: PaymentGateway = {
  name: "simulated",
  async createSession({ payment }) { return { id: `sim_${payment.id}`, url: `/pay/simulated/${payment.id}` }; },
  async retrieveSession(id) {
    const p = await (await getStore()).getPayment(id.replace(/^sim_/, ""));
    if (!p || p.provider !== "simulated") return null;
    return { id, paymentStatus: "paid", amountTotal: p.amountCents, currency: "eur", livemode: false, orderId: p.orderId, paymentId: p.id, paymentIntent: null, priceIds: [] };
  },
  async refundedCents(p) { return p.refundedCents ?? 0; },
};

const g = globalThis as unknown as { __pkGateway?: PaymentGateway | null };
export function setPaymentGateway(gw: PaymentGateway | null) { g.__pkGateway = gw; }
export function paymentGateway(): PaymentGateway | null {
  if (g.__pkGateway) return g.__pkGateway;
  const stripe = stripeClient();
  if (stripe) return stripeGateway(stripe);
  return config.simulationAllowed ? simulatedGateway : null;
}

export class CheckoutError extends Error {
  constructor(public code: "payments_unavailable" | "sales_blocked" | "not_ready" | "already_paid" | "premium_unavailable" | "bad_package", message: string) { super(message); }
}

/** A stable fingerprint of exactly what the buyer is paying to have analysed. */
export function inputHash(order: Order): string {
  const s = JSON.stringify([order.propertyId, order.needs, order.context ?? null, [...order.fileIds].sort(), order.declaredAreaNet, order.cadastralId]);
  return crypto.createHash("sha256").update(s).digest("hex");
}

/**
 * Fixes the input, package and price on the order and returns where to pay.
 * A repeated click (or a parallel one) lands on the same pending payment and
 * the same provider session, so the buyer cannot be charged twice.
 */
export async function startCheckout(order: Order, pkg: unknown, email?: string): Promise<{ url: string; payment: Payment }> {
  if (!isPackageId(pkg)) throw new CheckoutError("bad_package", "Избери пакет");
  const gw = paymentGateway();
  if (!gw) throw new CheckoutError("payments_unavailable", "Плащанията не са настроени.");
  if (gw.name !== "simulated") {
    const blockers = salesBlockers();
    if (blockers.length) throw new CheckoutError("sales_blocked", "Продажбите са спрени, докато настройката не е пълна.");
  }
  if (pkg === "premium" && !config.premium.available) throw new CheckoutError("premium_unavailable", "В момента няма свободен архитект за Premium.");
  if (!order.readiness.ready || order.status !== "awaiting_payment") throw new CheckoutError("not_ready", "Данните още не са достатъчни за плащане.");
  const store = await getStore();
  const existing = await store.listPayments(order.id);
  if (existing.some((p) => p.status === "paid" || p.status === "partially_refunded")) throw new CheckoutError("already_paid", "Тази поръчка вече е платена.");

  const def = CATALOG[pkg];
  const hash = inputHash(order);
  // A failed or expired attempt is final, so the next try needs its own payment and provider session;
  // repeated clicks within one attempt still map to the same id.
  const attempt = existing.filter((p) => p.status === "failed" || p.status === "expired").length;
  const id = `pay_${crypto.createHash("sha256").update(`${order.id}:${pkg}:${hash}:${PRICE_VERSION}:${attempt}`).digest("base64url").slice(0, 16)}`;
  const same = existing.find((p) => p.id === id && p.status === "pending" && p.checkoutUrl);
  if (same) return { url: same.checkoutUrl!, payment: same };
  for (const p of existing.filter((x) => x.status === "pending" && x.id !== id)) {
    await store.updatePayment({ ...p, status: "expired" });
    if (p.providerRef && gw.expireSession) await gw.expireSession(p.providerRef);
  }
  const test = true; // simulated and Stripe test mode only — live keys are refused in config
  const inputVersion = order.inputHash === hash ? (order.inputVersion ?? 1) : (order.inputVersion ?? 0) + 1;
  await store.updateOrder({ ...order, package: pkg, priceCents: def.priceCents, priceVersion: PRICE_VERSION, inputHash: hash, inputVersion, paymentState: "pending", test, updatedAt: new Date().toISOString() });
  const payment: Payment = {
    id, orderId: order.id, ownerId: order.ownerId, kind: "report", amountCents: def.priceCents, currency: "eur", provider: gw.name,
    status: "pending", createdAt: new Date().toISOString(), package: pkg, priceVersion: PRICE_VERSION, inputHash: hash, test,
  };
  const session = await gw.createSession({ order, payment, email, idempotencyKey: `checkout_${id}` });
  payment.providerRef = session.id;
  payment.checkoutUrl = session.url;
  try {
    await store.insertPayment(payment);
  } catch {
    const again = await store.getPayment(id); // a parallel request created it first
    if (again?.checkoutUrl) return { url: again.checkoutUrl, payment: again };
    throw new CheckoutError("payments_unavailable", "Опитай отново.");
  }
  await activity("package_selected", { ownerId: order.ownerId, orderId: order.id, pkg, test });
  await activity("checkout_started", { ownerId: order.ownerId, orderId: order.id, pkg, test });
  await crmEvent("imot_checkout", { ownerId: order.ownerId, orderId: order.id, pkg });
  return { url: session.url, payment };
}

export type ConfirmOutcome = "first" | "duplicate_event" | "already_paid" | "not_found" | "not_payable" | "ignored";
export interface EventResult { outcome: ConfirmOutcome; reason?: string }

/**
 * Confirms a payment from a provider session. The session is re-read from the
 * provider; the event payload alone is never trusted. Everything that must
 * happen once (event, payment, order, one job) happens in one transaction.
 */
export async function confirmFromSession(sessionId: string, eventId: string, eventType: string): Promise<EventResult> {
  const gw = paymentGateway();
  if (!gw) return { outcome: "ignored", reason: "no_gateway" };
  const s = await gw.retrieveSession(sessionId);
  if (!s) return { outcome: "ignored", reason: "unknown_session" };
  if (s.livemode) return { outcome: "ignored", reason: "livemode_not_allowed" };
  if (s.paymentStatus !== "paid") return { outcome: "ignored", reason: "not_paid" };
  if (!s.paymentId) return { outcome: "ignored", reason: "no_payment_id" };
  const store = await getStore();
  const payment = await store.getPayment(s.paymentId);
  if (!payment) return { outcome: "ignored", reason: "unknown_payment" };
  if (payment.provider !== gw.name) return { outcome: "ignored", reason: "provider_mismatch" };
  if (payment.providerRef !== s.id) return { outcome: "ignored", reason: "session_mismatch" };
  if (s.orderId !== payment.orderId) return { outcome: "ignored", reason: "order_mismatch" };
  if (s.amountTotal !== payment.amountCents || s.currency !== "eur") return { outcome: "ignored", reason: "amount_mismatch" };
  const def = payment.package ? CATALOG[payment.package] : null;
  if (!def || def.priceCents !== payment.amountCents) return { outcome: "ignored", reason: "package_mismatch" };
  const expectedPrice = process.env[def.stripePriceEnv];
  if (gw.name === "stripe_test" && expectedPrice && !s.priceIds.includes(expectedPrice)) return { outcome: "ignored", reason: "product_mismatch" };
  const order = await store.getOrder(payment.orderId);
  if (!order || order.inputHash !== payment.inputHash || order.package !== payment.package) return { outcome: "ignored", reason: "order_changed" };

  const outcome = await store.confirmPayment({
    paymentId: payment.id, eventId, eventType, paymentIntent: s.paymentIntent ?? undefined,
    job: { uniq: `analyze:${order.id}`, kind: "analyze_order", data: { orderId: order.id } },
  });
  if (outcome === "first") {
    await track("report_paid");
    await activity("paid", { ownerId: order.ownerId, orderId: order.id, pkg: payment.package, test: payment.test });
    await crmEvent("imot_paid", { ownerId: order.ownerId, orderId: order.id, pkg: payment.package! });
  }
  return { outcome };
}

async function findByIntent(intent: string): Promise<Payment | null> {
  return (await (await getStore()).listAllPayments()).find((p) => p.paymentIntent === intent) ?? null;
}

/** Records a refund. A full refund before the report exists stops the analysis. */
export async function applyRefund(payment: Payment, refundedCents: number, eventId: string): Promise<EventResult> {
  const store = await getStore();
  const { row } = await import("./ops");
  if (!(await store.insertRow("webhook_events", row({ uniq: eventId, orderId: payment.orderId, status: "processed", data: { type: "refund", refundedCents } })))) return { outcome: "duplicate_event" };
  const full = refundedCents >= payment.amountCents;
  await store.updatePayment({ ...payment, status: full ? "refunded" : "partially_refunded", refundedCents });
  const order = await store.getOrder(payment.orderId);
  if (order) {
    const stop = full && !["report_ready"].includes(order.status);
    await store.updateOrder({ ...order, paymentState: full ? "refunded" : "partially_refunded", status: stop ? "refunded" : order.status, updatedAt: new Date().toISOString() });
    if (full) await crmEvent("imot_refunded", { ownerId: order.ownerId, orderId: order.id, pkg: payment.package ?? "basic" });
  }
  return { outcome: "first" };
}

/** Handles a signature-verified Stripe event. */
export async function handleStripeEvent(event: Stripe.Event): Promise<EventResult> {
  const store = await getStore();
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      return confirmFromSession((event.data.object as Stripe.Checkout.Session).id, event.id, event.type);
    case "checkout.session.async_payment_failed":
    case "checkout.session.expired": {
      const s = event.data.object as Stripe.Checkout.Session;
      const p = s.metadata?.payment_id ? await store.getPayment(s.metadata.payment_id) : null;
      if (!p || p.providerRef !== s.id || p.status !== "pending") return { outcome: "ignored", reason: "nothing_pending" };
      const failed = event.type === "checkout.session.async_payment_failed";
      await store.updatePayment({ ...p, status: failed ? "failed" : "expired" });
      const o = await store.getOrder(p.orderId);
      if (o && o.status === "awaiting_payment") await store.updateOrder({ ...o, paymentState: failed ? "failed" : "expired", updatedAt: new Date().toISOString() });
      return { outcome: "first" };
    }
    case "charge.refunded": {
      const ch = event.data.object as Stripe.Charge;
      if (ch.livemode) return { outcome: "ignored", reason: "livemode_not_allowed" };
      const intent = typeof ch.payment_intent === "string" ? ch.payment_intent : ch.payment_intent?.id;
      const p = intent ? await findByIntent(intent) : null;
      if (!p) return { outcome: "ignored", reason: "unknown_payment" };
      return applyRefund(p, ch.amount_refunded, event.id);
    }
    default:
      return { outcome: "ignored", reason: "event_type" };
  }
}
