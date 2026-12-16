import "server-only";

/**
 * Runtime modes. Everything degrades to a clearly labelled local demo mode
 * when keys are missing. Nothing here ever enables live (non-test) payments.
 */
export const config = {
  get dataDir() {
    return process.env.DATA_DIR || ".data";
  },
  get supabase() {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
    return url && key ? { url, key } : null;
  },
  get stripe() {
    const key = process.env.STRIPE_SECRET_KEY;
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!key) return null;
    if (!key.startsWith("sk_test_") && !key.startsWith("rk_test_")) {
      // Hard stop for money, not for pages: a live key is never used. Payments stay off
      // (the config check shows it), and the rest of the site keeps working.
      return null;
    }
    return { key, webhookSecret: webhookSecret || null };
  },
  /** Webhook verification can be exercised without a Stripe account (tests). */
  get stripeWebhookSecret() {
    return process.env.STRIPE_WEBHOOK_SECRET || null;
  },
  /** One AI provider behind the server adapter. AI_API_KEY/AI_MODEL are the generic names; the old ones still work. */
  get anthropic() {
    const key = process.env.AI_API_KEY || process.env.ANTHROPIC_API_KEY;
    return key ? { key, model: process.env.AI_MODEL || process.env.ANTHROPIC_MODEL || "claude-opus-5-5" } : null;
  },
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
  /**
   * Mock mode (simulated payment, on-screen login link, mock CRM) is for local
   * work. In a production build it is off unless ALLOW_SIMULATED_PAYMENTS=1 is
   * set on purpose for a labelled demo; it is never available next to Stripe.
   */
  get simulationAllowed() {
    if (process.env.STRIPE_SECRET_KEY) return false;
    if (process.env.ALLOW_SIMULATED_PAYMENTS === "0") return false;
    return process.env.NODE_ENV !== "production" || process.env.ALLOW_SIMULATED_PAYMENTS === "1";
  },
  /**
   * Property catalogue (search, saved/compare, public property pages, listing
   * submissions). Off: the product analyses one property the buyer brings.
   * The code stays for later; CATALOG_ENABLED=1 turns it back on.
   */
  get catalogEnabled() {
    return process.env.CATALOG_ENABLED === "1";
  },
  get workerSecret() {
    return process.env.WORKER_SECRET || process.env.CRON_SECRET || null;
  },
  get ghl() {
    const token = process.env.GHL_TOKEN, locationId = process.env.GHL_LOCATION_ID;
    if (!token || !locationId) return null;
    let fieldMap: Record<string, string> = {};
    try { fieldMap = JSON.parse(process.env.GHL_FIELD_MAP || "{}"); } catch { fieldMap = {}; }
    return { token, locationId, fieldMap, base: process.env.GHL_API_BASE || "https://services.leadconnectorhq.com", version: process.env.GHL_API_VERSION || "2021-07-28", webhookSecret: process.env.GHL_WEBHOOK_SECRET || null };
  },
  /** Premium is sold only while an architect is available. */
  get premium() {
    return { available: process.env.PREMIUM_AVAILABLE === "1", slaDays: Number(process.env.PREMIUM_SLA_DAYS) || 5 };
  },
  get google() {
    const id = process.env.GOOGLE_CLIENT_ID, secret = process.env.GOOGLE_CLIENT_SECRET;
    return id && secret ? { id, secret } : null;
  },
  get appUrl() {
    return process.env.APP_URL || "http://localhost:3000";
  },
  get adminToken() {
    return process.env.ADMIN_TOKEN || (process.env.NODE_ENV === "production" ? null : "local-admin");
  },
};

export const PRICES = {
  reportCents: 1900,
  architectAddonCents: 6000,
} as const;

export function formatEur(cents: number) {
  return `${(cents / 100).toFixed(0)} €`;
}

export function modeSummary() {
  return {
    store: config.supabase ? "supabase" : "local",
    payments: process.env.STRIPE_SECRET_KEY ? "stripe_test" : "simulated",
    analysis: config.anthropic ? "claude" : "demo_rules",
  } as const;
}
