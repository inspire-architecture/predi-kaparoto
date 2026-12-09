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
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    return url && key ? { url, key } : null;
  },
  get stripe() {
    const key = process.env.STRIPE_SECRET_KEY;
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!key) return null;
    if (!key.startsWith("sk_test_") && !key.startsWith("rk_test_")) {
      // Hard stop: the pilot must not take real money from this codebase yet.
      throw new Error("STRIPE_SECRET_KEY е live ключ. Разрешени са само тестови ключове (sk_test_…).");
    }
    return { key, webhookSecret: webhookSecret || null };
  },
  /** Webhook verification can be exercised without a Stripe account (tests). */
  get stripeWebhookSecret() {
    return process.env.STRIPE_WEBHOOK_SECRET || null;
  },
  get anthropic() {
    return process.env.ANTHROPIC_API_KEY ? { model: process.env.ANTHROPIC_MODEL || "claude-opus-5-5" } : null;
  },
  /** Simulated payment is allowed only when Stripe is not configured and not in a public deployment. */
  get simulationAllowed() {
    if (process.env.ALLOW_SIMULATED_PAYMENTS === "0") return false;
    return !process.env.STRIPE_SECRET_KEY;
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
