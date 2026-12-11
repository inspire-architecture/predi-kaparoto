import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { Store } from "./types";
import type {
  Account,
  LoginToken,
  ListingSubmission,
  AnalyticsEvent,
  AnalyticsName,
  ArchitectRequest,
  ImportRun,
  Listing,
  Order,
  Payment,
  PossibleDuplicate,
  ProcessedEvent,
  Property,
  Report,
  ServiceRequest,
  Source,
  StoredFile,
} from "../types";

interface Db {
  version: 1;
  sources: Source[];
  properties: Property[];
  listings: Listing[];
  duplicates: PossibleDuplicate[];
  importRuns: ImportRun[];
  files: StoredFile[];
  orders: Order[];
  payments: Payment[];
  processedEvents: ProcessedEvent[];
  reports: Report[];
  architectRequests: ArchitectRequest[];
  serviceRequests: ServiceRequest[];
  analytics: AnalyticsEvent[];
  flags: Record<string, boolean>;
  accounts: Account[];
  loginTokens: LoginToken[];
  submissions: ListingSubmission[];
}

const empty = (): Db => ({
  version: 1,
  sources: [],
  properties: [],
  listings: [],
  duplicates: [],
  importRuns: [],
  files: [],
  orders: [],
  payments: [],
  processedEvents: [],
  reports: [],
  architectRequests: [],
  serviceRequests: [],
  analytics: [],
  flags: {},
  accounts: [],
  loginTokens: [],
  submissions: [],
});

// One lock per process, shared across Next's separate module graphs.
const g = globalThis as unknown as { __pkLock?: Promise<unknown> };

/**
 * JSON-file store for local demo mode. Reads the file on every operation so
 * route handlers and pages (separate module instances in dev) stay consistent;
 * writes are serialized and atomic (tmp + rename).
 */
export class LocalStore implements Store {
  constructor(private file: string) {}

  private read(): Db {
    if (!fs.existsSync(this.file)) return empty();
    return { ...empty(), ...JSON.parse(fs.readFileSync(this.file, "utf8")) };
  }

  private write(db: Db) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
    fs.renameSync(tmp, this.file);
  }

  private async tx<T>(fn: (db: Db) => T): Promise<T> {
    const prev = g.__pkLock ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((r) => (release = r));
    g.__pkLock = prev.then(() => next);
    await prev;
    try {
      const db = this.read();
      const result = fn(db);
      this.write(db);
      return result;
    } finally {
      release();
    }
  }

  private async q<T>(fn: (db: Db) => T): Promise<T> {
    return fn(this.read());
  }

  isEmpty() {
    return !fs.existsSync(this.file);
  }

  async seed(fill: (db: Pick<Db, "sources" | "properties" | "listings" | "duplicates">) => void) {
    await this.tx((db) => {
      if (db.properties.length > 0) return;
      fill(db);
    });
  }

  listSources() { return this.q((db) => db.sources); }
  getSource(id: string) { return this.q((db) => db.sources.find((s) => s.id === id) ?? null); }
  upsertSource(s: Source) {
    return this.tx((db) => {
      const i = db.sources.findIndex((x) => x.id === s.id);
      if (i >= 0) db.sources[i] = s; else db.sources.push(s);
    });
  }

  listPublicProperties() { return this.q((db) => db.properties.filter((p) => !p.ownerId)); }
  getProperty(id: string) { return this.q((db) => db.properties.find((p) => p.id === id) ?? null); }
  getPropertiesByIds(ids: string[]) { return this.q((db) => db.properties.filter((p) => ids.includes(p.id))); }
  findPropertyByCadastralId(c: string) {
    return this.q((db) => db.properties.find((p) => !p.ownerId && p.cadastralId === c) ?? null);
  }
  insertProperty(p: Property) { return this.tx((db) => void db.properties.push(p)); }
  updateProperty(p: Property) {
    return this.tx((db) => { db.properties = db.properties.map((x) => (x.id === p.id ? p : x)); });
  }
  listListings(propertyIds?: string[]) {
    return this.q((db) => (propertyIds ? db.listings.filter((l) => propertyIds.includes(l.propertyId)) : db.listings));
  }
  findListing(sourceId: string, externalId: string) {
    return this.q((db) => db.listings.find((l) => l.sourceId === sourceId && l.externalId === externalId) ?? null);
  }
  insertListing(l: Listing) {
    return this.tx((db) => {
      if (db.listings.some((x) => x.sourceId === l.sourceId && x.externalId === l.externalId)) {
        throw new Error("unique_violation: listing (source_id, external_id)");
      }
      db.listings.push(l);
    });
  }
  updateListing(l: Listing) {
    return this.tx((db) => { db.listings = db.listings.map((x) => (x.id === l.id ? l : x)); });
  }

  listDuplicates() { return this.q((db) => db.duplicates); }
  insertDuplicateIfNew(d: PossibleDuplicate) {
    return this.tx((db) => {
      const exists = db.duplicates.some(
        (x) => (x.listingA === d.listingA && x.listingB === d.listingB) || (x.listingA === d.listingB && x.listingB === d.listingA),
      );
      if (!exists) db.duplicates.push(d);
      return !exists;
    });
  }
  insertImportRun(r: ImportRun) { return this.tx((db) => void db.importRuns.unshift(r)); }
  listImportRuns(limit = 20) { return this.q((db) => db.importRuns.slice(0, limit)); }

  insertFile(f: StoredFile) { return this.tx((db) => void db.files.push(f)); }
  getFile(id: string) { return this.q((db) => db.files.find((f) => f.id === id) ?? null); }
  listFiles(orderId: string) { return this.q((db) => db.files.filter((f) => f.orderId === orderId)); }

  insertOrder(o: Order) { return this.tx((db) => void db.orders.push(o)); }
  getOrder(id: string) { return this.q((db) => db.orders.find((o) => o.id === id) ?? null); }
  updateOrder(o: Order) {
    return this.tx((db) => { db.orders = db.orders.map((x) => (x.id === o.id ? o : x)); });
  }
  listOrdersByOwner(ownerId: string) { return this.q((db) => db.orders.filter((o) => o.ownerId === ownerId)); }
  transitionOrder(id: string, from: Order["status"][], to: Order["status"]) {
    return this.tx((db) => {
      const o = db.orders.find((x) => x.id === id);
      if (!o || !from.includes(o.status)) return null;
      o.status = to;
      o.updatedAt = new Date().toISOString();
      return { ...o };
    });
  }

  insertPayment(p: Payment) { return this.tx((db) => void db.payments.push(p)); }
  getPayment(id: string) { return this.q((db) => db.payments.find((p) => p.id === id) ?? null); }
  updatePayment(p: Payment) {
    return this.tx((db) => { db.payments = db.payments.map((x) => (x.id === p.id ? p : x)); });
  }
  listPayments(orderId: string) { return this.q((db) => db.payments.filter((p) => p.orderId === orderId)); }
  claimPayment(paymentId: string, eventId: string) {
    return this.tx((db) => {
      if (db.processedEvents.some((e) => e.eventId === eventId)) return "duplicate_event" as const;
      const p = db.payments.find((x) => x.id === paymentId);
      db.processedEvents.push({ eventId, paymentId: p ? paymentId : null, at: new Date().toISOString() });
      if (!p) return "not_found" as const;
      if (p.status === "paid") return "already_paid" as const;
      p.status = "paid";
      p.paidAt = new Date().toISOString();
      return "first" as const;
    });
  }

  getReportByOrder(orderId: string) { return this.q((db) => db.reports.find((r) => r.orderId === orderId) ?? null); }
  insertReportIfAbsent(r: Report) {
    return this.tx((db) => {
      if (db.reports.some((x) => x.orderId === r.orderId)) return false;
      db.reports.push(r);
      return true;
    });
  }

  getArchitectRequest(orderId: string) {
    return this.q((db) => db.architectRequests.find((a) => a.orderId === orderId) ?? null);
  }
  upsertArchitectRequest(a: ArchitectRequest) {
    return this.tx((db) => {
      const i = db.architectRequests.findIndex((x) => x.orderId === a.orderId);
      if (i >= 0) db.architectRequests[i] = a; else db.architectRequests.push(a);
    });
  }
  insertServiceRequest(s: ServiceRequest) { return this.tx((db) => void db.serviceRequests.push(s)); }
  listServiceRequests() { return this.q((db) => db.serviceRequests); }

  insertAnalytics(e: AnalyticsEvent) { return this.tx((db) => void db.analytics.push(e)); }
  countAnalytics() {
    return this.q((db) => {
      const out: Record<AnalyticsName, number> = {
        search: 0, property_saved: 0, check_started: 0, report_paid: 0, architect_requested: 0,
      };
      for (const e of db.analytics) out[e.name] = (out[e.name] ?? 0) + 1;
      return out;
    });
  }

  getAccount(id: string) { return this.q((db) => db.accounts.find((a) => a.id === id) ?? null); }
  getAccountByEmail(email: string) { return this.q((db) => db.accounts.find((a) => a.email === email) ?? null); }
  upsertAccount(a: Account) {
    return this.tx((db) => {
      const i = db.accounts.findIndex((x) => x.id === a.id);
      if (i >= 0) db.accounts[i] = a; else db.accounts.push(a);
    });
  }
  insertLoginToken(t: LoginToken) {
    return this.tx((db) => {
      // keep the table small: drop expired tokens
      const now = new Date().toISOString();
      db.loginTokens = db.loginTokens.filter((x) => x.expiresAt > now && !x.usedAt);
      db.loginTokens.push(t);
    });
  }
  countLoginTokensSince(email: string, sinceIso: string) {
    return this.q((db) => db.loginTokens.filter((t) => t.email === email && t.createdAt >= sinceIso).length);
  }
  consumeLoginToken(tokenHash: string, nowIso: string) {
    return this.tx((db) => {
      const t = db.loginTokens.find((x) => x.tokenHash === tokenHash);
      if (!t || t.usedAt || t.expiresAt < nowIso) return null;
      t.usedAt = nowIso;
      return { ...t };
    });
  }
  reassignOwner(from: string, to: string) {
    return this.tx((db) => {
      for (const list of [db.orders, db.files, db.payments, db.reports, db.architectRequests, db.serviceRequests] as { ownerId: string }[][]) {
        for (const x of list) if (x.ownerId === from) x.ownerId = to;
      }
      for (const p of db.properties) if (p.ownerId === from) p.ownerId = to;
    });
  }

  getFlag(name: string) { return this.q((db) => !!db.flags[name]); }
  setFlag(name: string, value: boolean) { return this.tx((db) => void (db.flags[name] = value)); }

  insertSubmission(x: ListingSubmission) { return this.tx((db) => void db.submissions.push(x)); }
  getSubmission(id: string) { return this.q((db) => db.submissions.find((x) => x.id === id) ?? null); }
  updateSubmission(x: ListingSubmission) {
    return this.tx((db) => { db.submissions = db.submissions.map((y) => (y.id === x.id ? x : y)); });
  }
  listSubmissions() { return this.q((db) => [...db.submissions].sort((a, b) => b.createdAt.localeCompare(a.createdAt))); }
  listSubmissionsByOwner(ownerId: string) {
    return this.q((db) => db.submissions.filter((x) => x.ownerId === ownerId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }
}
