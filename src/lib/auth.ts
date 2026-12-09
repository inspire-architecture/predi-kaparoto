import "server-only";
import crypto from "node:crypto";
import { getStore } from "./store";
import { currentOwnerId, setOwnerCookie } from "./session";
import { sendLoginEmail, type SendResult } from "./email";
import type { Account } from "./types";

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

export async function requestLogin(emailInput: string, nextInput: unknown): Promise<SendResult> {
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
    tokenHash: hash(token), email, next, createdAt: now.toISOString(),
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
  let account = await store.getAccountByEmail(t.email);
  if (!account) {
    account = { id: crypto.randomUUID(), email: t.email, createdAt: now, lastLoginAt: now };
  } else {
    account = { ...account, lastLoginAt: now };
  }
  await store.upsertAccount(account);
  const anon = await currentOwnerId();
  if (anon && anon !== account.id && !(await store.getAccount(anon))) {
    await store.reassignOwner(anon, account.id);
  }
  await setOwnerCookie(account.id, 30);
  return t.next;
}

export async function currentAccount(): Promise<Account | null> {
  const id = await currentOwnerId();
  if (!id) return null;
  return (await getStore()).getAccount(id);
}
