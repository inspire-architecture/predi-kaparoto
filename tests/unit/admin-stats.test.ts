import { describe, expect, it } from "vitest";
import { dropoff, financeByOrder, financeByPackage, funnel, incompleteNote } from "@/lib/adminStats";
import type { Order, Payment, Row } from "@/lib/types";

const T0 = Date.parse("2026-12-01T10:00:00Z");
const at = (h: number) => new Date(T0 + h * 3600_000).toISOString();
let n = 0;
const ev = (name: string, ownerId: string, orderId: string | null, h: number, data: Record<string, unknown> = {}): Row => ({ id: `e${++n}`, status: name, ownerId, orderId, createdAt: at(h), data });
const order = (id: string, ownerId: string, p: Partial<Order> = {}): Order => ({
  id, ownerId, propertyId: "p", status: "awaiting_payment", needs: { mustHave: [], niceToHave: [], notes: "", architectQuestion: "" },
  cadastralId: null, declaredAreaNet: null, fileIds: [], readiness: { ready: true, missing: [], limitations: [], checkedAt: at(0) }, analysisAttempts: 0, createdAt: at(0), updatedAt: at(0), ...p,
} as Order);
const pay = (id: string, orderId: string, p: Partial<Payment> = {}): Payment => ({ id, orderId, ownerId: "u", kind: "report", amountCents: 1900, currency: "eur", provider: "stripe_test", status: "paid", paidAt: at(2), createdAt: at(1), ...p } as Payment);

describe("funnel", () => {
  // u1: two orders, one paid. u2: one order, checkout only. u3: registered only.
  const orders = [order("o1", "u1", { package: "basic", test: true }), order("o2", "u1", { package: "pro", test: true }), order("o3", "u2", { package: "basic", test: true })];
  const events = [
    ev("user_registered", "u1", null, 0), ev("user_registered", "u2", null, 0), ev("user_registered", "u3", null, 0),
    ev("draft_created", "u1", "o1", 1), ev("draft_created", "u1", "o2", 1), ev("draft_created", "u2", "o3", 1),
    ev("data_confirmed", "u1", "o1", 1), ev("data_confirmed", "u1", "o2", 1), ev("data_confirmed", "u2", "o3", 1),
    ev("package_selected", "u1", "o1", 2), ev("package_selected", "u2", "o3", 2),
    ev("checkout_started", "u1", "o1", 2), ev("checkout_started", "u2", "o3", 2),
    ev("paid", "u1", "o1", 3),
  ];
  it("counts unique users and orders separately and divides by the previous step", () => {
    const f = funnel(events, orders, {}, "test", true); // a deployment without live mode: everything is test
    const by = Object.fromEntries(f.map((r) => [r.id, r]));
    expect(by.user_registered).toMatchObject({ users: 3, orders: null, convUsers: null });
    expect(by.draft_created).toMatchObject({ users: 2, orders: 3 });
    expect(by.draft_created.convUsers).toBeCloseTo(2 / 3);
    expect(by.draft_created.convOrders).toBeNull(); // registration has no orders to divide by
    expect(by.package_selected).toMatchObject({ users: 2, orders: 2 });
    expect(by.package_selected.convOrders).toBeCloseTo(2 / 3);
    expect(by.paid).toMatchObject({ users: 1, orders: 1 });
    expect(by.paid.convUsers).toBeCloseTo(1 / 2);
    expect(by.paid.denominator).toMatch(/платили ÷ започнали checkout/);
    expect(by.report_ready.convUsers).toBe(0);
    expect(by.report_opened.convUsers).toBeNull(); // 0 ready reports: no denominator
  });
  it("filters by package and never mixes test with real", () => {
    const pro = funnel(events, orders, { pkg: "pro" }, "test");
    expect(pro.find((r) => r.id === "draft_created")).toMatchObject({ users: 1, orders: 1 });
    expect(pro.find((r) => r.id === "user_registered")!.users).toBe(1); // only the user who has a Pro order
    expect(funnel(events, orders, {}, "real").every((r) => r.users === 0 || r.id === "user_registered")).toBe(true);
    expect(funnel(events, orders, {}, "real").find((r) => r.id === "user_registered")!.users).toBe(1); // u3 has no test order
    const mixed = [...orders, order("o9", "u9", { test: false })];
    const more = [...events, ev("draft_created", "u9", "o9", 1)];
    expect(funnel(more, mixed, {}, "real").find((r) => r.id === "draft_created")).toMatchObject({ users: 1, orders: 1 });
    expect(funnel(more, mixed, {}, "test").find((r) => r.id === "draft_created")).toMatchObject({ users: 2, orders: 3 });
    expect(funnel(more, mixed, {}, "real", true).find((r) => r.id === "draft_created")!.orders).toBe(0); // no live mode: all test
  });
  it("applies the period", () => {
    expect(funnel(events, orders, { from: at(2.5) }, "test").find((r) => r.id === "paid")!.orders).toBe(1);
    expect(funnel(events, orders, { to: at(2.5) }, "test").find((r) => r.id === "paid")!.orders).toBe(0);
  });
});

describe("drop-off window", () => {
  const orders = [order("a", "u1", { test: true }), order("b", "u2", { test: true }), order("c", "u3", { test: true })];
  const events = [
    ev("checkout_started", "u1", "a", 0), ev("paid", "u1", "a", 5),      // paid inside 24 h
    ev("checkout_started", "u2", "b", 0), ev("paid", "u2", "b", 30),     // paid, but after the window
    ev("checkout_started", "u3", "c", 40),                               // window not over yet at "now"
  ];
  it("judges only finished windows", () => {
    const now = new Date(T0 + 48 * 3600_000);
    const r = dropoff(events, orders, {}, "test", 24, now).find((x) => x.from === "Checkout")!;
    expect(r).toMatchObject({ reached: 3, eligible: 2, dropped: 1, unit: "поръчки" });
    const wide = dropoff(events, orders, {}, "test", 36, now).find((x) => x.from === "Checkout")!;
    expect(wide).toMatchObject({ eligible: 2, dropped: 0 });
  });
});

describe("finance", () => {
  const orders = [order("o1", "u1", { package: "basic", test: true, status: "report_ready" }), order("o2", "u2", { package: "basic", test: true, status: "report_ready" }), order("o3", "u3", { package: "premium", test: true })];
  const payments = [pay("p1", "o1"), pay("p2", "o2", { refundedCents: 1900, status: "refunded" }), pay("p3", "o3", { amountCents: 14900, provider: "simulated" }), pay("p4", "o1", { paidAt: undefined, status: "pending" })];
  const costs: Row[] = [
    { id: "c1", orderId: "o1", status: "payment_fee", createdAt: at(3), data: { cents: 53, known: true } },
    { id: "c2", orderId: "o1", status: "ai", createdAt: at(3), data: { cents: 40, known: true, inputTokens: 1000, outputTokens: 500 } },
    { id: "c3", orderId: "o2", status: "ai", createdAt: at(3), data: { cents: null, known: false, inputTokens: 900, outputTokens: 400 } },
  ];
  const reviews: Row[] = [{ id: "r1", orderId: "o3", status: "approved", createdAt: at(4), data: {} }];
  it("subtracts refunds and known costs, and flags what is unknown", () => {
    const rows = financeByOrder(orders, payments, costs, reviews);
    const o1 = rows.find((r) => r.orderId === "o1")!;
    expect(o1).toMatchObject({ revenueCents: 1900, refundCents: 0, feeCents: 53, aiCents: 40, residualCents: 1807, unknown: [] });
    expect(incompleteNote(o1.unknown)).toBeNull();
    const o2 = rows.find((r) => r.orderId === "o2")!;
    expect(o2.residualCents).toBe(0);
    expect(o2.unknown).toEqual(expect.arrayContaining(["AI", "платежна такса"]));
    expect(incompleteNote(o2.unknown)).toMatch(/^непълно: липсва разход за /);
    const o3 = rows.find((r) => r.orderId === "o3")!;
    expect(o3.unknown).toEqual(["експертен труд"]); // simulated payment has no fee; approved review without minutes
    const basic = financeByPackage(rows, "test").find((p) => p.pkg === "basic")!;
    expect(basic).toMatchObject({ orders: 2, incompleteOrders: 1, revenueCents: 3800, refundCents: 1900, inputTokens: 1900 });
    expect(financeByPackage(rows, "real")).toEqual([]);
  });
});
