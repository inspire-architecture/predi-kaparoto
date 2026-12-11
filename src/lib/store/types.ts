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
  OrderStatus,
  Payment,
  PossibleDuplicate,
  Property,
  Report,
  ServiceRequest,
  Source,
  StoredFile,
} from "../types";

/**
 * Persistence boundary. Only server code talks to it. Ownership checks happen in
 * the service layer (lib/access.ts) and, for Supabase, are backed by RLS that
 * denies all direct client access (see supabase/migrations).
 */
export interface Store {
  // sources
  listSources(): Promise<Source[]>;
  getSource(id: string): Promise<Source | null>;
  upsertSource(s: Source): Promise<void>;

  // properties & listings
  listPublicProperties(): Promise<Property[]>;
  getProperty(id: string): Promise<Property | null>;
  getPropertiesByIds(ids: string[]): Promise<Property[]>;
  findPropertyByCadastralId(cadastralId: string): Promise<Property | null>;
  insertProperty(p: Property): Promise<void>;
  updateProperty(p: Property): Promise<void>;
  listListings(propertyIds?: string[]): Promise<Listing[]>;
  findListing(sourceId: string, externalId: string): Promise<Listing | null>;
  insertListing(l: Listing): Promise<void>;
  updateListing(l: Listing): Promise<void>;

  // duplicates & imports
  listDuplicates(): Promise<PossibleDuplicate[]>;
  insertDuplicateIfNew(d: PossibleDuplicate): Promise<boolean>;
  insertImportRun(r: ImportRun): Promise<void>;
  listImportRuns(limit?: number): Promise<ImportRun[]>;

  // private files & orders
  insertFile(f: StoredFile): Promise<void>;
  getFile(id: string): Promise<StoredFile | null>;
  listFiles(orderId: string): Promise<StoredFile[]>;
  insertOrder(o: Order): Promise<void>;
  getOrder(id: string): Promise<Order | null>;
  updateOrder(o: Order): Promise<void>;
  listOrdersByOwner(ownerId: string): Promise<Order[]>;
  /** Atomically move an order from one of `from` to `to`. Returns the updated order or null. */
  transitionOrder(id: string, from: OrderStatus[], to: OrderStatus): Promise<Order | null>;

  // payments (idempotency lives here)
  insertPayment(p: Payment): Promise<void>;
  getPayment(id: string): Promise<Payment | null>;
  updatePayment(p: Payment): Promise<void>;
  listPayments(orderId: string): Promise<Payment[]>;
  /**
   * Records a provider event and marks the payment paid, atomically.
   * Returns "first" only once per payment, regardless of how many events arrive.
   */
  claimPayment(paymentId: string, eventId: string): Promise<"first" | "duplicate_event" | "already_paid" | "not_found">;

  // reports
  getReportByOrder(orderId: string): Promise<Report | null>;
  /** Unique per order. Returns false if a report already exists. */
  insertReportIfAbsent(r: Report): Promise<boolean>;

  // follow-ups
  getArchitectRequest(orderId: string): Promise<ArchitectRequest | null>;
  upsertArchitectRequest(a: ArchitectRequest): Promise<void>;
  insertServiceRequest(s: ServiceRequest): Promise<void>;
  listServiceRequests(): Promise<ServiceRequest[]>;

  // analytics (no personal data)
  insertAnalytics(e: AnalyticsEvent): Promise<void>;
  countAnalytics(): Promise<Record<AnalyticsName, number>>;

  // accounts & passwordless sign-in
  getAccount(id: string): Promise<Account | null>;
  getAccountByEmail(email: string): Promise<Account | null>;
  upsertAccount(a: Account): Promise<void>;
  insertLoginToken(t: LoginToken): Promise<void>;
  countLoginTokensSince(email: string, sinceIso: string): Promise<number>;
  /** Marks the token used and returns it, only if unused and unexpired. Atomic. */
  consumeLoginToken(tokenHash: string, nowIso: string): Promise<LoginToken | null>;
  /** Moves everything owned by an anonymous browser id to an account id. */
  reassignOwner(fromOwnerId: string, toOwnerId: string): Promise<void>;

  // dev-only switches (local demo mode)
  getFlag(name: string): Promise<boolean>;
  setFlag(name: string, value: boolean): Promise<void>;

  // listings sent in by owners/agencies (free, reviewed before publishing)
  insertSubmission(x: ListingSubmission): Promise<void>;
  getSubmission(id: string): Promise<ListingSubmission | null>;
  updateSubmission(x: ListingSubmission): Promise<void>;
  listSubmissions(): Promise<ListingSubmission[]>;
  listSubmissionsByOwner(ownerId: string): Promise<ListingSubmission[]>;
}
