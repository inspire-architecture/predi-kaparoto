import "server-only";
import type { Order, Payment, Row } from "./types";

/**
 * Admin numbers. Pure functions over rows already read from the store, so the
 * definitions (what is counted, divided by what) live in one tested place.
 * Nothing here reads files, URLs or secrets.
 */
export const FUNNEL_STEPS = [
  { id: "user_registered", label: "Регистрация", perOrder: false },
  { id: "draft_created", label: "Чернова", perOrder: true },
  { id: "data_confirmed", label: "Потвърдени данни", perOrder: true },
  { id: "package_selected", label: "Избран пакет", perOrder: true },
  { id: "checkout_started", label: "Checkout", perOrder: true },
  { id: "paid", label: "Платено", perOrder: true },
  { id: "report_ready", label: "Готов доклад", perOrder: true },
  { id: "report_opened", label: "Отворен доклад", perOrder: true },
] as const;
export type StepId = (typeof FUNNEL_STEPS)[number]["id"];

export type DataKind = "test" | "real";
export interface StatsFilter { from?: string; to?: string; pkg?: string; source?: string; status?: string }

type Ev = { name: StepId; ownerId: string; orderId: string | null; at: string; pkg: string | null; source: string | null; kind: DataKind };

/**
 * Test or real. An event is test when it, or its order, is marked test. When
 * the deployment cannot take real money at all (`allTest`), everything is test.
 */
function normalise(events: Row[], orders: Order[], allTest: boolean): Ev[] {
  const byId = new Map(orders.map((o) => [o.id, o]));
  const testOwners = new Set(orders.filter((o) => o.test).map((o) => o.ownerId));
  const names = new Set<string>(FUNNEL_STEPS.map((s) => s.id));
  const out: Ev[] = [];
  for (const r of events) {
    if (!r.status || !names.has(r.status) || !r.ownerId) continue;
    const d = r.data as { package?: string | null; source?: string | null; test?: boolean | null };
    const o = r.orderId ? byId.get(r.orderId) : undefined;
    const test = allTest || d.test === true || o?.test === true || (!r.orderId && testOwners.has(r.ownerId));
    out.push({ name: r.status as StepId, ownerId: r.ownerId, orderId: r.orderId ?? null, at: r.createdAt, pkg: d.package ?? o?.package ?? null, source: d.source ?? o?.source ?? null, kind: test ? "test" : "real" });
  }
  return out;
}

function applyFilter(evs: Ev[], orders: Order[], f: StatsFilter): Ev[] {
  const byId = new Map(orders.map((o) => [o.id, o]));
  const orderOk = (o: Order | undefined) => !!o && (!f.pkg || o.package === f.pkg) && (!f.status || o.status === f.status) && (!f.source || o.source === f.source);
  const orderLevel = !!(f.pkg || f.status);
  // With a package or status filter, a registration counts only if that user has a matching order.
  const ownersWithMatch = orderLevel ? new Set(orders.filter(orderOk).map((o) => o.ownerId)) : null;
  return evs.filter((e) => {
    if (f.from && e.at < f.from) return false;
    if (f.to && e.at > f.to) return false;
    if (e.orderId) {
      if (orderLevel && !orderOk(byId.get(e.orderId))) return false;
      if (f.source && !orderLevel && e.source !== f.source && byId.get(e.orderId)?.source !== f.source) return false;
    } else {
      if (ownersWithMatch && !ownersWithMatch.has(e.ownerId)) return false;
      if (f.source && e.source !== f.source) return false;
    }
    return true;
  });
}

export interface FunnelRow {
  id: StepId; label: string; users: number; orders: number | null;
  /** Share of the previous step, by unique users and by orders; null when the denominator is 0 or does not apply. */
  convUsers: number | null; convOrders: number | null;
  denominator: string;
}

const DENOMINATOR: Record<StepId, string> = {
  user_registered: "начало на фунията — няма знаменател",
  draft_created: "потребители с чернова ÷ регистрирани потребители (поръчките нямат знаменател: регистрацията не е поръчка)",
  data_confirmed: "с потвърдени данни ÷ с чернова",
  package_selected: "избрали пакет ÷ с потвърдени данни",
  checkout_started: "започнали checkout ÷ избрали пакет",
  paid: "платили ÷ започнали checkout",
  report_ready: "с готов доклад ÷ платили",
  report_opened: "отворили доклада ÷ с готов доклад",
};

export function funnel(events: Row[], orders: Order[], f: StatsFilter, kind: DataKind, allTest = false): FunnelRow[] {
  const evs = applyFilter(normalise(events, orders, allTest), orders, f).filter((e) => e.kind === kind);
  const rows: FunnelRow[] = [];
  let prev: { users: number; orders: number | null } | null = null;
  for (const s of FUNNEL_STEPS) {
    const mine = evs.filter((e) => e.name === s.id);
    const users = new Set(mine.map((e) => e.ownerId)).size;
    const ords = s.perOrder ? new Set(mine.map((e) => e.orderId).filter(Boolean)).size : null;
    rows.push({
      id: s.id, label: s.label, users, orders: ords,
      convUsers: prev && prev.users > 0 ? users / prev.users : null,
      convOrders: prev && prev.orders !== null && prev.orders > 0 && ords !== null ? ords / prev.orders : null,
      denominator: DENOMINATOR[s.id],
    });
    prev = { users, orders: ords };
  }
  return rows;
}

export interface DropoffRow { from: string; to: string; unit: "потребители" | "поръчки"; reached: number; eligible: number; dropped: number }

/**
 * Who reached a step and did not reach the next one within `hours`.
 * Only those whose window has already passed are judged ("eligible");
 * the rest are still within their time and count as neither.
 */
export function dropoff(events: Row[], orders: Order[], f: StatsFilter, kind: DataKind, hours = 24, now = new Date(), allTest = false): DropoffRow[] {
  const evs = applyFilter(normalise(events, orders, allTest), orders, f).filter((e) => e.kind === kind);
  const win = hours * 3600_000;
  const out: DropoffRow[] = [];
  for (let i = 0; i < FUNNEL_STEPS.length - 1; i++) {
    const a = FUNNEL_STEPS[i], b = FUNNEL_STEPS[i + 1];
    const byOrder = a.perOrder; // registration → draft is judged per user
    const key = (e: Ev) => (byOrder ? e.orderId : e.ownerId);
    const first = new Map<string, number>();
    for (const e of evs) if (e.name === a.id) { const k = key(e); if (k) first.set(k, Math.min(first.get(k) ?? Infinity, Date.parse(e.at))); }
    const next = new Map<string, number[]>();
    for (const e of evs) if (e.name === b.id) { const k = key(e); if (k) (next.get(k) ?? next.set(k, []).get(k)!).push(Date.parse(e.at)); }
    let eligible = 0, dropped = 0;
    for (const [k, t] of first) {
      if (now.getTime() - t < win) continue;
      eligible++;
      if (!(next.get(k) ?? []).some((n) => n >= t && n - t <= win)) dropped++;
    }
    out.push({ from: a.label, to: b.label, unit: byOrder ? "поръчки" : "потребители", reached: first.size, eligible, dropped });
  }
  return out;
}

export interface OrderFinance {
  orderId: string; ownerId: string; pkg: string; kind: DataKind;
  revenueCents: number; refundCents: number;
  feeCents: number; aiCents: number; serviceCents: number; expertCents: number;
  inputTokens: number; outputTokens: number;
  /** Direct costs we could not put a number on. Non-empty ⇒ the residual is incomplete. */
  unknown: string[];
  residualCents: number;
}

const COST_LABEL: Record<string, string> = { payment_fee: "платежна такса", ai: "AI", service: "услуги", expert: "експертен труд" };

/** One line per order that was ever paid. The residual is revenue − refunds − known direct costs; it is not profit. */
export function financeByOrder(orders: Order[], payments: Payment[], costs: Row[], reviews: Row[] = [], f: StatsFilter = {}, allTest = false): OrderFinance[] {
  const out: OrderFinance[] = [];
  for (const o of orders) {
    const pays = payments.filter((p) => p.orderId === o.id && !!p.paidAt);
    if (!pays.length) continue;
    const paidAt = pays.map((p) => p.paidAt!).sort()[0];
    if (f.from && paidAt < f.from) continue;
    if (f.to && paidAt > f.to) continue;
    if (f.pkg && o.package !== f.pkg) continue;
    if (f.status && o.status !== f.status) continue;
    if (f.source && o.source !== f.source) continue;
    const sum = { payment_fee: 0, ai: 0, service: 0, expert: 0 } as Record<string, number>;
    const unknown = new Set<string>();
    let inputTokens = 0, outputTokens = 0;
    const mine = costs.filter((c) => c.orderId === o.id);
    for (const c of mine) {
      const d = c.data as { cents?: number | null; known?: boolean; inputTokens?: number | null; outputTokens?: number | null };
      const k = c.status ?? "service";
      if (!(k in sum)) continue;
      if (typeof d.cents !== "number" || d.known === false) unknown.add(COST_LABEL[k]); else sum[k] += d.cents;
      if (k === "ai") { inputTokens += d.inputTokens ?? 0; outputTokens += d.outputTokens ?? 0; }
    }
    // A real card payment always has a fee; with no entry for it the fee is unknown, not zero.
    if (!mine.some((c) => c.status === "payment_fee") && pays.some((p) => p.provider !== "simulated")) unknown.add(COST_LABEL.payment_fee);
    // An approved architect review is labour even when nobody entered the minutes.
    if (reviews.some((r) => r.orderId === o.id && r.status === "approved") && !mine.some((c) => c.status === "expert")) unknown.add(COST_LABEL.expert);
    const revenueCents = pays.reduce((s, p) => s + p.amountCents, 0);
    const refundCents = pays.reduce((s, p) => s + (p.refundedCents ?? 0), 0);
    out.push({
      orderId: o.id, ownerId: o.ownerId, pkg: o.package ?? pays[0].package ?? "—",
      kind: allTest || o.test === true || pays.some((p) => p.test === true || p.provider === "simulated") ? "test" : "real",
      revenueCents, refundCents, feeCents: sum.payment_fee, aiCents: sum.ai, serviceCents: sum.service, expertCents: sum.expert,
      inputTokens, outputTokens, unknown: [...unknown],
      residualCents: revenueCents - refundCents - sum.payment_fee - sum.ai - sum.service - sum.expert,
    });
  }
  return out;
}

export interface PackageFinance extends Omit<OrderFinance, "orderId" | "ownerId" | "kind"> { orders: number; incompleteOrders: number }

export function financeByPackage(rows: OrderFinance[], kind: DataKind): PackageFinance[] {
  const m = new Map<string, PackageFinance>();
  for (const r of rows.filter((x) => x.kind === kind)) {
    const a = m.get(r.pkg) ?? { pkg: r.pkg, orders: 0, incompleteOrders: 0, revenueCents: 0, refundCents: 0, feeCents: 0, aiCents: 0, serviceCents: 0, expertCents: 0, inputTokens: 0, outputTokens: 0, unknown: [], residualCents: 0 };
    a.orders++;
    if (r.unknown.length) a.incompleteOrders++;
    for (const k of ["revenueCents", "refundCents", "feeCents", "aiCents", "serviceCents", "expertCents", "inputTokens", "outputTokens", "residualCents"] as const) a[k] += r[k];
    a.unknown = [...new Set([...a.unknown, ...r.unknown])];
    m.set(r.pkg, a);
  }
  return [...m.values()].sort((a, b) => a.pkg.localeCompare(b.pkg));
}

/** "непълно: липсва разход за …" or null when every direct cost is known. */
export const incompleteNote = (unknown: string[]) => (unknown.length ? `непълно: липсва разход за ${unknown.join(", ")}` : null);

export function parseFilter(sp: Record<string, string | string[] | undefined>): StatsFilter & { hours: number } {
  const v = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : (sp[k] as string | undefined))?.trim() || undefined;
  const day = (s: string | undefined, end: boolean) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T${end ? "23:59:59.999" : "00:00:00.000"}Z` : undefined);
  const h = Number(v("hours"));
  return { from: day(v("from"), false), to: day(v("to"), true), pkg: v("pkg"), source: v("source"), status: v("status"), hours: Number.isFinite(h) && h >= 1 && h <= 720 ? Math.round(h) : 24 };
}
