// Domain model. Property = the physical apartment. Listing = one source's offer for it.

export type SourceKind = "demo" | "agency_feed" | "portal_adapter" | "manual";

export interface SourceRights {
  /** Written confirmation of access exists (contract / API terms). */
  accessConfirmed: boolean;
  fields: string[]; // fields we may store and show
  photos: boolean;
  storage: boolean;
  display: boolean;
  confirmedAt?: string;
  note?: string;
}

export interface Source {
  id: string;
  name: string;
  kind: SourceKind;
  enabled: boolean;
  rights: SourceRights;
  homepage?: string;
}

export type Construction = "тухла" | "панел" | "ЕПК" | "пълзящ кофраж" | "неизвестно";
export type Condition =
  | "завършен"
  | "акт 14"
  | "акт 15"
  | "акт 16"
  | "за ремонт"
  | "обзаведен"
  | "неизвестно";

export interface PartyInfo {
  name: string;
  eik?: string;
  registry?: string; // e.g. "Търговски регистър"
  document?: string; // e.g. "Разрешение за строеж № ..."
  checkedAt?: string;
  /** True only when a source explicitly links this company to this building. */
  linkedToBuilding: boolean;
  sourceRef?: string;
}

/** Facts read from a plan that was attached to the demo listing (fixture, not AI). */
export interface PlanFacts {
  label: string; // "Схема от обявата, стр. 1"
  totalNetArea?: number;
  rooms: { name: string; area?: number; separateEntrance?: boolean }[];
  dimensioned: boolean;
}

export interface Property {
  id: string;
  demo: boolean;
  ownerId?: string; // set for manually added (private) properties
  title: string;
  district: string;
  addressHint: string;
  areaNet: number | null; // използваема площ, m²
  areaGross: number | null; // застроена/обща площ с ид. части
  bedrooms: number | null; // отделни спални; null = не е потвърдено
  bedroomsBasis: "plan" | "listing_text" | "unknown";
  floor: number | null;
  totalFloors: number | null;
  construction: Construction;
  condition: Condition;
  yearBuilt: number | null;
  metro: { station: string; distanceM: number; basis: string } | null; // only with credible basis
  hasPlan: boolean;
  planFacts?: PlanFacts;
  cadastralId: string | null;
  seller?: PartyInfo;
  investor?: PartyInfo;
  builder?: PartyInfo;
  description: string;
  photoHue: number; // demo placeholder visuals
  createdAt: string;
  updatedAt: string;
}

export type ListingStatus = "active" | "removed";

export interface ListingChange {
  at: string;
  field: string;
  from: string | number | null;
  to: string | number | null;
}

export interface Listing {
  id: string;
  propertyId: string;
  sourceId: string;
  externalId: string;
  url: string;
  priceEur: number;
  status: ListingStatus;
  firstSeenAt: string;
  lastCheckedAt: string;
  history: ListingChange[];
  rawTitle: string;
}

export interface PossibleDuplicate {
  id: string;
  listingA: string;
  listingB: string;
  reason: string;
  status: "open" | "confirmed_same" | "confirmed_different";
  createdAt: string;
}

export interface ImportError {
  row: number;
  externalId?: string;
  field: string;
  message: string;
}

export interface ImportRun {
  id: string;
  sourceId: string;
  format: "csv" | "xml";
  fileName: string;
  at: string;
  created: number;
  updated: number;
  unchanged: number;
  removed: number;
  mergedBySecureMatch: number;
  possibleDuplicates: number;
  errors: ImportError[];
}

export type FileKind = "plan" | "photo" | "other";

export interface StoredFile {
  id: string;
  ownerId: string;
  orderId: string;
  kind: FileKind;
  originalName: string; // sanitized
  mime: string;
  size: number;
  storagePath: string; // private path, never public
  createdAt: string;
}

export interface BuyerNeeds {
  mustHave: string[];
  niceToHave: string[];
  notes: string;
  architectQuestion: string;
}

export interface Readiness {
  ready: boolean;
  missing: { code: string; ask: string }[]; // blocking
  limitations: string[]; // non-blocking, shown in report scope
  checkedAt: string;
}

export type OrderStatus =
  | "draft" // material not yet sufficient
  | "awaiting_payment"
  | "paid"
  | "processing"
  | "expert_review"    // Premium: analysis done, waiting for the architect's approval
  | "report_ready"
  | "analysis_failed"
  | "needs_attention"  // paid, but a person must look at it (no new payment is asked)
  | "refunded";

export type PackageId = "basic" | "pro" | "premium";
export type PaymentState = "none" | "pending" | "paid" | "failed" | "expired" | "partially_refunded" | "refunded";

/** What the buyer told us about the purchase. null = "не знам". */
export interface BuyerContext {
  purpose: "home" | "investment" | "other" | null;
  totalBudgetEur: number | null;
  renovation: "none" | "cosmetic" | "partial" | "complete" | "new_finish" | null;
}

export interface Order {
  id: string;
  ownerId: string;
  propertyId: string;
  status: OrderStatus;
  needs: BuyerNeeds;
  cadastralId: string | null;
  declaredAreaNet: number | null;
  fileIds: string[];
  readiness: Readiness;
  analysisAttempts: number;
  lastErrorCode?: string;
  /** Chosen at checkout and frozen with the price and the input it was sold for. */
  package?: PackageId;
  priceCents?: number;
  priceVersion?: string;
  inputVersion?: number;
  inputHash?: string;
  context?: BuyerContext;
  paymentState?: PaymentState;
  /** true for simulated and Stripe test-mode orders; kept apart from real money in admin. */
  test?: boolean;
  source?: string;
  openedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type PaymentKind = "report" | "architect";

export interface Payment {
  id: string;
  orderId: string;
  ownerId: string;
  kind: PaymentKind;
  amountCents: number;
  currency: "eur";
  provider: "stripe_test" | "simulated";
  providerRef?: string; // Stripe Checkout session id
  status: "pending" | "paid" | "failed" | "expired" | "partially_refunded" | "refunded";
  paidAt?: string;
  package?: PackageId;
  priceVersion?: string;
  inputHash?: string;
  checkoutUrl?: string;
  paymentIntent?: string;
  refundedCents?: number;
  test?: boolean;
  createdAt: string;
}

export type FindingStatus = "confirmed" | "discrepancy" | "not_verified";

export interface Finding {
  claim: string;
  observed: string;
  sourceRef: { label: string; page?: string };
  date: string;
  status: FindingStatus;
  nextCheck: string;
}

export interface Report {
  id: string;
  orderId: string;
  ownerId: string;
  propertyId: string;
  generator: "claude" | "demo_rules";
  model?: string;
  sections: {
    architecture: Finding[];
    ownership: Finding[];
    developer: Finding[];
  };
  scopeNotes: string[];
  nextAction: { title: string; why: string };
  createdAt: string;
  package?: PackageId;
  version?: number;
  extras?: ReportExtras;
}

export interface ReportExtras {
  missing: string[];
  viewingQuestions: string[];
  /** Pro and Premium only. Ranges with their assumptions, never a quote. */
  renovation?: { level: string; areaM2: number; lowEur: number; midEur: number; highEur: number; assumptions: string[] };
  budget?: { totalEur: number; feesEur: number; budgetEur: number | null; fits: boolean | null; assumptions: string[] };
  negotiation?: string[];
  /** Premium only, written and approved by the architect. */
  expertOpinion?: { text: string; approvedBy: string; approvedAt: string };
}

/** A generic row for the operational tables (jobs, outbox, audit log, …). */
export interface Row<D = Record<string, unknown>> {
  id: string;
  ownerId?: string | null;
  orderId?: string | null;
  uniq?: string | null;
  status?: string | null;
  createdAt: string;
  updatedAt?: string;
  data: D;
}
export const ROW_TABLES = [
  "consent_events", "webhook_events", "jobs", "expert_reviews", "activity_events", "cost_entries",
  "crm_outbox", "crm_contacts", "audit_log", "ai_runs", "service_tasks", "rate_limits",
] as const;
export type RowTable = (typeof ROW_TABLES)[number];

export interface ArchitectRequest {
  id: string;
  orderId: string;
  ownerId: string;
  question: string;
  status: "awaiting_payment" | "queued" | "in_review" | "done";
  createdAt: string;
}

export interface ServiceRequest {
  id: string;
  ownerId: string;
  propertyId?: string;
  /** A step of the buyer's ladder (lib/packages.ts); "lawyer" kept for older requests. */
  type: "lawyer" | "onsite" | "pre_deposit" | "deal" | "second_budget" | "design" | "handover";
  areaM2?: number;
  hasPreliminaryContract?: boolean;
  note: string;
  contactEmail: string;
  status: "awaiting_quote";
  createdAt: string;
}

export type AnalyticsName =
  | "search"
  | "property_saved"
  | "check_started"
  | "report_paid"
  | "architect_requested";

export interface AnalyticsEvent {
  name: AnalyticsName;
  at: string; // truncated to the hour, no user id, no IP
}

export interface ProcessedEvent {
  eventId: string;
  paymentId: string | null;
  at: string;
}

/** A buyer account. Its id is the same owner id used on orders, files and payments. */
export interface Account {
  id: string;
  email: string; // lower-case
  createdAt: string;
  lastLoginAt: string;
  role?: "client" | "expert" | "admin";
  phone?: string;
  termsVersion?: string;
  termsAcceptedAt?: string;
  authProvider?: "email" | "google";
  deletedAt?: string;
}

/** One-time sign-in link. Only the SHA-256 of the token is stored. */
export interface LoginToken {
  tokenHash: string;
  email: string;
  next: string;
  createdAt: string;
  expiresAt: string;
  usedAt?: string;
  signup?: SignupChoices;
}

/** What was ticked on the sign-in form. Terms are separate from the two optional marketing consents. */
export interface SignupChoices { terms: boolean; emailOptIn: boolean; smsOptIn: boolean; phone?: string }

/**
 * A listing sent in by an owner or agency through the site. It stays private
 * until an admin reviews it; publishing creates a public Property + Listing.
 * Listing is free and never affects ranking or reports.
 */
export interface ListingSubmission {
  id: string;
  ownerId: string;             // account that sent it
  contactEmail: string;        // never shown publicly
  role: "owner" | "agency";
  agencyName?: string;
  title: string;
  district: string;
  priceEur: number;
  areaNet: number | null;
  areaGross: number | null;
  bedrooms: number | null;
  floor: number | null;
  totalFloors: number | null;
  construction: Construction;
  condition: Condition;
  yearBuilt: number | null;
  cadastralId: string | null;
  url?: string;
  description: string;
  rightsDeclared: true;        // sender confirms they may publish this data
  status: "pending_review" | "published" | "rejected";
  reviewNote?: string;
  propertyId?: string;
  createdAt: string;
  reviewedAt?: string;
}
