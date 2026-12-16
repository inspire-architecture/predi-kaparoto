import type Stripe from "stripe";
import type { PaymentGateway, SessionInfo } from "@/lib/payments";
import type { AiProvider } from "@/lib/ai/gateway";
import type { Order, Payment, PackageId } from "@/lib/types";

/** In-memory cookie jar standing in for next/headers cookies(). */
export const jar = new Map<string, string>();
export const cookieStore = {
  get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
  set: (name: string, value: string) => void jar.set(name, value),
  delete: (name: string | { name: string }) => void jar.delete(typeof name === "string" ? name : name.name),
};

/** Mock payment provider with counters. Like Stripe, the same idempotency key returns the same session. */
export function mockGateway() {
  const sessions = new Map<string, SessionInfo>();
  const byKey = new Map<string, { id: string; url: string }>();
  const refunds = new Map<string, number>();
  const calls = { create: 0, retrieve: 0, refunded: 0, expire: 0 };
  const expired: string[] = [];
  let n = 0;
  const gw: PaymentGateway = {
    name: "stripe_test",
    async createSession({ order, payment, idempotencyKey }) {
      calls.create++;
      const prev = byKey.get(idempotencyKey);
      if (prev) return prev;
      const id = `cs_test_${++n}`;
      sessions.set(id, { id, paymentStatus: "unpaid", amountTotal: payment.amountCents, currency: "eur", livemode: false, orderId: order.id, paymentId: payment.id, paymentIntent: `pi_test_${n}`, priceIds: [] });
      const out = { id, url: `https://pay.test/${id}` };
      byKey.set(idempotencyKey, out);
      return out;
    },
    async retrieveSession(id) { calls.retrieve++; const s = sessions.get(id); return s ? { ...s } : null; },
    async refundedCents(p: Payment) { calls.refunded++; return refunds.get(p.id) ?? 0; },
    async expireSession(id) { calls.expire++; expired.push(id); },
  };
  return {
    gw, sessions, byKey, refunds, calls, expired,
    pay(sessionId: string) { sessions.get(sessionId)!.paymentStatus = "paid"; },
    patch(sessionId: string, p: Partial<SessionInfo>) { Object.assign(sessions.get(sessionId)!, p); },
  };
}

export type AiMode = "ok" | "timeout" | "refusal";
export function mockAi(build: (i: Parameters<AiProvider["analyze"]>[0]) => unknown) {
  const state = { calls: 0, mode: "ok" as AiMode };
  const provider: AiProvider = {
    name: "mock",
    async analyze(i) {
      state.calls++;
      if (state.mode === "timeout") throw new Error("socket hang up");
      if (state.mode === "refusal") throw new Error("ai_refusal");
      return { report: build(i) as never, model: "mock-1", usage: { inputTokens: 1000, outputTokens: 500 } };
    },
  };
  return { provider, state };
}

export function stripeEvent(type: string, object: Record<string, unknown>, id: string): Stripe.Event {
  return { id, object: "event", type, livemode: false, created: 1, api_version: "2025-01-01", data: { object } } as unknown as Stripe.Event;
}

export type { Order, Payment, PackageId };
