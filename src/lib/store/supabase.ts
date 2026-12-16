import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Store } from "./types";
import type {
  Account, LoginToken,
  AnalyticsEvent, AnalyticsName, ArchitectRequest, ImportRun, Listing, Order, OrderStatus, Payment,
  ListingSubmission, PossibleDuplicate, Row, RowTable, Property, Report, ServiceRequest, Source, StoredFile,
} from "../types";

/**
 * Supabase adapter (service role, server only). Mirrors LocalStore semantics.
 * NOTE: implemented against supabase/migrations/0001_init.sql but not yet run
 * against a live project in this MVP.
 */
export class SupabaseStore implements Store {
  private db: SupabaseClient;
  constructor(url: string, serviceKey: string) {
    this.db = createClient(url, serviceKey, { auth: { persistSession: false } });
  }

  private async docs<T>(q: PromiseLike<{ data: { doc: unknown }[] | null; error: unknown }>): Promise<T[]> {
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []).map((r) => r.doc as T);
  }
  private async one<T>(q: PromiseLike<{ data: { doc: unknown } | null; error: unknown }>): Promise<T | null> {
    const { data, error } = await q;
    if (error) throw error;
    return (data?.doc as T) ?? null;
  }
  private async ok(q: PromiseLike<{ error: unknown }>) {
    const { error } = await q;
    if (error) throw error;
  }

  listSources() { return this.docs<Source>(this.db.from("sources").select("doc")); }
  getSource(id: string) { return this.one<Source>(this.db.from("sources").select("doc").eq("id", id).maybeSingle()); }
  upsertSource(s: Source) { return this.ok(this.db.from("sources").upsert({ id: s.id, enabled: s.enabled, doc: s })); }

  listPublicProperties() { return this.docs<Property>(this.db.from("properties").select("doc").is("owner_id", null)); }
  getProperty(id: string) { return this.one<Property>(this.db.from("properties").select("doc").eq("id", id).maybeSingle()); }
  getPropertiesByIds(ids: string[]) { return this.docs<Property>(this.db.from("properties").select("doc").in("id", ids)); }
  findPropertyByCadastralId(c: string) {
    return this.one<Property>(
      this.db.from("properties").select("doc").is("owner_id", null).eq("cadastral_id", c).limit(1).maybeSingle(),
    );
  }
  private propRow(p: Property) { return { id: p.id, owner_id: p.ownerId ?? null, cadastral_id: p.cadastralId, doc: p }; }
  insertProperty(p: Property) { return this.ok(this.db.from("properties").insert(this.propRow(p))); }
  updateProperty(p: Property) { return this.ok(this.db.from("properties").update(this.propRow(p)).eq("id", p.id)); }

  listListings(ids?: string[]) {
    const q = this.db.from("listings").select("doc");
    return this.docs<Listing>(ids ? q.in("property_id", ids) : q);
  }
  findListing(sourceId: string, externalId: string) {
    return this.one<Listing>(
      this.db.from("listings").select("doc").eq("source_id", sourceId).eq("external_id", externalId).maybeSingle(),
    );
  }
  private listingRow(l: Listing) {
    return { id: l.id, property_id: l.propertyId, source_id: l.sourceId, external_id: l.externalId, status: l.status, doc: l };
  }
  insertListing(l: Listing) { return this.ok(this.db.from("listings").insert(this.listingRow(l))); }
  updateListing(l: Listing) { return this.ok(this.db.from("listings").update(this.listingRow(l)).eq("id", l.id)); }

  listDuplicates() { return this.docs<PossibleDuplicate>(this.db.from("possible_duplicates").select("doc")); }
  async insertDuplicateIfNew(d: PossibleDuplicate) {
    const [a, b] = [d.listingA, d.listingB].sort();
    const { error } = await this.db.from("possible_duplicates").insert({ id: d.id, listing_a: a, listing_b: b, doc: d });
    if (error && (error as { code?: string }).code === "23505") return false;
    if (error) throw error;
    return true;
  }
  insertImportRun(r: ImportRun) { return this.ok(this.db.from("import_runs").insert({ id: r.id, at: r.at, doc: r })); }
  listImportRuns(limit = 20) {
    return this.docs<ImportRun>(this.db.from("import_runs").select("doc").order("at", { ascending: false }).limit(limit));
  }

  insertFile(f: StoredFile) {
    return this.ok(this.db.from("files").insert({ id: f.id, owner_id: f.ownerId, order_id: f.orderId, doc: f }));
  }
  getFile(id: string) { return this.one<StoredFile>(this.db.from("files").select("doc").eq("id", id).maybeSingle()); }
  listFiles(orderId: string) { return this.docs<StoredFile>(this.db.from("files").select("doc").eq("order_id", orderId)); }

  private orderRow(o: Order) { return { id: o.id, owner_id: o.ownerId, status: o.status, updated_at: o.updatedAt, doc: o }; }
  insertOrder(o: Order) { return this.ok(this.db.from("orders").insert(this.orderRow(o))); }
  getOrder(id: string) { return this.one<Order>(this.db.from("orders").select("doc").eq("id", id).maybeSingle()); }
  updateOrder(o: Order) { return this.ok(this.db.from("orders").update(this.orderRow(o)).eq("id", o.id)); }
  listOrdersByOwner(ownerId: string) { return this.docs<Order>(this.db.from("orders").select("doc").eq("owner_id", ownerId)); }
  async transitionOrder(id: string, from: OrderStatus[], to: OrderStatus) {
    const { data, error } = await this.db.rpc("transition_order", { p_id: id, p_from: from, p_to: to });
    if (error) throw error;
    return (data as Order | null) ?? null;
  }

  private payRow(p: Payment) { return { id: p.id, order_id: p.orderId, owner_id: p.ownerId, status: p.status, doc: p }; }
  insertPayment(p: Payment) { return this.ok(this.db.from("payments").insert(this.payRow(p))); }
  getPayment(id: string) { return this.one<Payment>(this.db.from("payments").select("doc").eq("id", id).maybeSingle()); }
  updatePayment(p: Payment) { return this.ok(this.db.from("payments").update(this.payRow(p)).eq("id", p.id)); }
  listPayments(orderId: string) { return this.docs<Payment>(this.db.from("payments").select("doc").eq("order_id", orderId)); }
  async claimPayment(paymentId: string, eventId: string) {
    const { data, error } = await this.db.rpc("claim_payment", { p_payment_id: paymentId, p_event_id: eventId });
    if (error) throw error;
    return data as "first" | "duplicate_event" | "already_paid" | "not_found";
  }

  getReportByOrder(orderId: string) { return this.one<Report>(this.db.from("reports").select("doc").eq("order_id", orderId).maybeSingle()); }
  async insertReportIfAbsent(r: Report) {
    const { error } = await this.db.from("reports").insert({ id: r.id, order_id: r.orderId, owner_id: r.ownerId, doc: r });
    if (error && (error as { code?: string }).code === "23505") return false;
    if (error) throw error;
    return true;
  }

  getArchitectRequest(orderId: string) {
    return this.one<ArchitectRequest>(this.db.from("architect_requests").select("doc").eq("order_id", orderId).maybeSingle());
  }
  upsertArchitectRequest(a: ArchitectRequest) {
    return this.ok(this.db.from("architect_requests").upsert({ order_id: a.orderId, owner_id: a.ownerId, doc: a }));
  }
  insertServiceRequest(s: ServiceRequest) {
    return this.ok(this.db.from("service_requests").insert({ id: s.id, owner_id: s.ownerId, doc: s }));
  }
  listServiceRequests() { return this.docs<ServiceRequest>(this.db.from("service_requests").select("doc")); }

  insertAnalytics(e: AnalyticsEvent) { return this.ok(this.db.from("analytics_events").insert({ name: e.name, at: e.at })); }
  async countAnalytics() {
    const names: AnalyticsName[] = ["search", "property_saved", "check_started", "report_paid", "architect_requested"];
    const out = {} as Record<AnalyticsName, number>;
    for (const n of names) {
      const { count, error } = await this.db.from("analytics_events").select("id", { count: "exact", head: true }).eq("name", n);
      if (error) throw error;
      out[n] = count ?? 0;
    }
    return out;
  }

  getAccount(id: string) { return this.one<Account>(this.db.from("accounts").select("doc").eq("id", id).maybeSingle()); }
  getAccountByEmail(email: string) { return this.one<Account>(this.db.from("accounts").select("doc").eq("email", email).maybeSingle()); }
  upsertAccount(a: Account) { return this.ok(this.db.from("accounts").upsert({ id: a.id, email: a.email, doc: a })); }
  insertLoginToken(t: LoginToken) {
    return this.ok(this.db.from("login_tokens").insert({ token_hash: t.tokenHash, email: t.email, created_at: t.createdAt, expires_at: t.expiresAt, doc: t }));
  }
  async countLoginTokensSince(email: string, sinceIso: string) {
    const { count, error } = await this.db.from("login_tokens").select("token_hash", { count: "exact", head: true }).eq("email", email).gte("created_at", sinceIso);
    if (error) throw error;
    return count ?? 0;
  }
  async consumeLoginToken(tokenHash: string, nowIso: string) {
    const { data, error } = await this.db.rpc("consume_login_token", { p_hash: tokenHash, p_now: nowIso });
    if (error) throw error;
    return (data as LoginToken | null) ?? null;
  }
  async reassignOwner(from: string, to: string) {
    const { error } = await this.db.rpc("reassign_owner", { p_from: from, p_to: to });
    if (error) throw error;
  }

  async getFlag(name: string) {
    const { data } = await this.db.from("app_flags").select("value").eq("name", name).maybeSingle();
    return !!data?.value;
  }
  setFlag(name: string, value: boolean) { return this.ok(this.db.from("app_flags").upsert({ name, value })); }

  private subRow(x: ListingSubmission) {
    return { id: x.id, owner_id: x.ownerId, status: x.status, created_at: x.createdAt, doc: x };
  }
  insertSubmission(x: ListingSubmission) { return this.ok(this.db.from("listing_submissions").insert(this.subRow(x))); }
  getSubmission(id: string) {
    return this.one<ListingSubmission>(this.db.from("listing_submissions").select("doc").eq("id", id).maybeSingle());
  }
  updateSubmission(x: ListingSubmission) { return this.ok(this.db.from("listing_submissions").update(this.subRow(x)).eq("id", x.id)); }
  listSubmissions() {
    return this.docs<ListingSubmission>(this.db.from("listing_submissions").select("doc").order("created_at", { ascending: false }).limit(200));
  }
  listSubmissionsByOwner(ownerId: string) {
    return this.docs<ListingSubmission>(this.db.from("listing_submissions").select("doc").eq("owner_id", ownerId).order("created_at", { ascending: false }));
  }

  private toRow(r: Record<string, unknown>): Row {
    return { id: r.id as string, ownerId: r.owner_id as string | null, orderId: r.order_id as string | null, uniq: r.uniq as string | null, status: r.status as string | null,
      createdAt: new Date(r.created_at as string).toISOString(), updatedAt: r.updated_at ? new Date(r.updated_at as string).toISOString() : undefined, data: (r.data ?? {}) as Record<string, unknown> };
  }
  private fromRow(r: Row) {
    return { id: r.id, owner_id: r.ownerId ?? null, order_id: r.orderId ?? null, uniq: r.uniq ?? null, status: r.status ?? null, created_at: r.createdAt, updated_at: new Date().toISOString(), data: r.data };
  }
  async insertRow(table: RowTable, row: Row) {
    const { error } = await this.db.from(table).insert(this.fromRow(row));
    if (error && (error as { code?: string }).code === "23505") return false;
    if (error) throw error;
    return true;
  }
  async getRow(table: RowTable, id: string) {
    const { data, error } = await this.db.from(table).select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    return data ? this.toRow(data) : null;
  }
  async getRowByUniq(table: RowTable, uniq: string) {
    const { data, error } = await this.db.from(table).select("*").eq("uniq", uniq).maybeSingle();
    if (error) throw error;
    return data ? this.toRow(data) : null;
  }
  updateRow(table: RowTable, row: Row) { return this.ok(this.db.from(table).update(this.fromRow(row)).eq("id", row.id)); }
  async listRows(table: RowTable, f: { ownerId?: string; orderId?: string; status?: string; since?: string; limit?: number } = {}) {
    let q = this.db.from(table).select("*").order("created_at", { ascending: false }).limit(f.limit ?? 5000);
    if (f.ownerId) q = q.eq("owner_id", f.ownerId);
    if (f.orderId) q = q.eq("order_id", f.orderId);
    if (f.status) q = q.eq("status", f.status);
    if (f.since) q = q.gte("created_at", f.since);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []).map((r) => this.toRow(r));
  }
  async casRow(table: RowTable, id: string, from: string[], to: string, patch: Record<string, unknown> = {}) {
    const { data, error } = await this.db.rpc("pk_cas_row", { p_table: table, p_id: id, p_from: from, p_to: to, p_patch: patch });
    if (error) throw error;
    return data ? this.toRow(data as Record<string, unknown>) : null;
  }
  async claimJobs(nowIso: string, limit: number, lockSeconds: number) {
    const { data, error } = await this.db.rpc("pk_claim_jobs", { p_now: nowIso, p_limit: limit, p_lock_seconds: lockSeconds });
    if (error) throw error;
    return ((data ?? []) as Record<string, unknown>[]).map((r) => this.toRow(r));
  }
  async confirmPayment(a: { paymentId: string; eventId: string; eventType: string; paymentIntent?: string; job: { uniq: string; kind: string; data: Record<string, unknown> } }) {
    const { data, error } = await this.db.rpc("pk_confirm_payment", {
      p_payment_id: a.paymentId, p_event_id: a.eventId, p_event_type: a.eventType, p_payment_intent: a.paymentIntent ?? null,
      p_job_uniq: a.job.uniq, p_job_data: { kind: a.job.kind, attempts: 0, ...a.job.data },
    });
    if (error) throw error;
    return data as "first" | "duplicate_event" | "already_paid" | "not_found" | "not_payable";
  }
  listAllOrders() { return this.docs<Order>(this.db.from("orders").select("doc").limit(10000)); }
  listAllPayments() { return this.docs<Payment>(this.db.from("payments").select("doc").limit(10000)); }
  listAccounts() { return this.docs<Account>(this.db.from("accounts").select("doc").limit(10000)); }
  async hitRateLimit(key: string, windowSeconds: number, max: number) {
    const { data, error } = await this.db.rpc("pk_rate_limit", { p_key: key, p_window: windowSeconds });
    if (error) throw error;
    return (data as number) > max;
  }
  updateReport(r: Report) { return this.ok(this.db.from("reports").update({ doc: r }).eq("id", r.id)); }
}
