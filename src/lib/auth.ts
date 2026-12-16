import "server-only";
import crypto from "node:crypto";
import { getStore } from "./store";
import { currentOwnerId, setOwnerCookie } from "./session";
import { sendLoginEmail, type SendResult } from "./email";
import type { Account, SignupChoices } from "./types";
import { activity } from "./ops";
import { crmEvent } from "./crm/outbox";
import { recordConsent, TERMS_VERSION } from "./consent";

const TTL_MIN = 15;
const MAX_PER_15_MIN = 5;
const hash = (t: string) => crypto.createHash("sha256").update(t).digest("hex");

export function normalizeEmail(input: string): string | null {
  const e = input.trim().toLowerCase();
  return e.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? e : null;
}

/** Only same-site relative paths are allowed as a post-login destination. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && /^\/(?!\/)[\w\-/?=&.%]*$/.test(next) ? next.slice(0, 200) : "/account";
}

export class LoginError extends Error {
  constructor(message: string, readonly status: 400 | 429 = 400) { super(message); }
}

export function parseSignup(b: Record<string, unknown>): SignupChoices {
  const digits = String(b.phone ?? "").replace(/[^\d+]/g, "");
  const phone = /^\+?\d{8,15}$/.test(digits) ? digits : undefined;
  return { terms: b.terms === true, emailOptIn: b.emailOptIn === true, smsOptIn: b.smsOptIn === true, phone };
}

export async function requestLogin(emailInput: string, nextInput: unknown, signup?: SignupChoices): Promise<SendResult> {
  if (signup && !signup.terms) throw new LoginError("Приеми условията, за да продължиш.");
  if (signup?.smsOptIn && !signup.phone) throw new LoginError("За оферти по SMS е нужен телефон.");
  const email = normalizeEmail(emailInput);
  if (!email) throw new LoginError("Въведи валиден имейл.");
  const store = await getStore();
  const since = new Date(Date.now() - TTL_MIN * 60_000).toISOString();
  if ((await store.countLoginTokensSince(email, since)) >= MAX_PER_15_MIN) {
    throw new LoginError("Изпратихме няколко линка наскоро. Опитай отново след 15 минути.", 429);
  }
  const token = crypto.randomBytes(32).toString("base64url");
  const now = new Date();
  const next = safeNext(nextInput);
  await store.insertLoginToken({
    tokenHash: hash(token), email, next, signup, createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + TTL_MIN * 60_000).toISOString(),
  });
  return sendLoginEmail(email, `/auth/verify?token=${token}`);
}

/**
 * Consumes the one-time token, finds or creates the account and moves the
 * anonymous browser's orders, files and payments into it.
 */
export async function completeLogin(token: string): Promise<string | null> {
  if (!/^[\w-]{20,100}$/.test(token)) return null;
  const store = await getStore();
  const now = new Date().toISOString();
  const t = await store.consumeLoginToken(hash(token), now);
  if (!t) return null;
  const next = await signIn(t.email, "email", t.signup);
  return next ? t.next : null;
}

/**
 * Finds or creates the account, moves the anonymous browser's drafts into it
 * and, for a new account, records the choices and the user_registered event.
 * Shared by the email link and Google sign-in.
 */
export async function signIn(email: string, provider: "email" | "google", signup?: SignupChoices): Promise<Account | null> {
  const store = await getStore();
  const now = new Date().toISOString();
  let account = await store.getAccountByEmail(email);
  const isNew = !account;
  if (account?.deletedAt) return null;
  if (!account) {
    account = { id: crypto.randomUUID(), email, createdAt: now, lastLoginAt: now, role: "client", authProvider: provider,
      ...(signup?.terms ? { termsVersion: TERMS_VERSION, termsAcceptedAt: now } : {}), ...(signup?.phone ? { phone: signup.phone } : {}) };
  } else {
    account = { ...account, lastLoginAt: now, ...(signup?.phone && !account.phone ? { phone: signup.phone } : {}),
      ...(signup?.terms && !account.termsAcceptedAt ? { termsVersion: TERMS_VERSION, termsAcceptedAt: now } : {}) };
  }
  await store.upsertAccount(account);
  const anon = await currentOwnerId();
  if (anon && anon !== account.id && !(await store.getAccount(anon))) {
    await store.reassignOwner(anon, account.id);
    // The funnel steps and jobs recorded before sign-in follow the drafts into the account.
    for (const t of ["activity_events", "jobs", "service_tasks", "cost_entries"] as const) {
      for (const r of await store.listRows(t, { ownerId: anon })) await store.updateRow(t, { ...r, ownerId: account.id });
    }
  }
  await setOwnerCookie(account.id, 30);
  if (isNew) {
    // Unticked boxes are recorded as "no", so the state is known and offers stay blocked.
    await recordConsent(account.id, "email", signup?.emailOptIn === true, "registration");
    await recordConsent(account.id, "sms", signup?.smsOptIn === true, "registration");
    await activity("user_registered", { ownerId: account.id, source: provider });
    await crmEvent("user_registered", { ownerId: account.id });
    for (const o of await store.listOrdersByOwner(account.id)) await crmEvent("imot_draft", { ownerId: account.id, orderId: o.id });
  } else if (signup) {
    if (signup.emailOptIn) await recordConsent(account.id, "email", true, "registration");
    if (signup.smsOptIn) await recordConsent(account.id, "sms", true, "registration");
  }
  return account;
}

export async function currentAccount(): Promise<Account | null> {
  const id = await currentOwnerId();
  if (!id) return null;
  return (await getStore()).getAccount(id);
}
