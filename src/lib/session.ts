import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { config } from "./config";

/**
 * Anonymous, signed browser identity. No registration is needed to search;
 * private files, orders and reports are bound to this id.
 */
const COOKIE = "pk_uid";

function secret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (process.env.NODE_ENV === "production" && config.supabase) {
    throw new Error("SESSION_SECRET е задължителен извън локален режим");
  }
  const file = path.resolve(config.dataDir, "session-secret");
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
  }
  return fs.readFileSync(file, "utf8").trim();
}

const sign = (id: string) => crypto.createHmac("sha256", secret()).update(id).digest("base64url");

export function verifyToken(token: string | undefined): string | null {
  if (!token) return null;
  const [id, sig] = token.split(".");
  if (!id || !sig || !/^[a-f0-9-]{36}$/.test(id)) return null;
  const expected = sign(id);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? id : null;
}

/** Read-only: for server components. */
export async function currentOwnerId(): Promise<string | null> {
  const jar = await cookies();
  return verifyToken(jar.get(COOKIE)?.value);
}

/** For route handlers: returns the owner id, creating the cookie if needed. */
export async function ensureOwnerId(): Promise<string> {
  const jar = await cookies();
  const existing = verifyToken(jar.get(COOKIE)?.value);
  if (existing) return existing;
  const id = crypto.randomUUID();
  jar.set(COOKIE, `${id}.${sign(id)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 180,
  });
  return id;
}

/** Switch the browser to another owner id (used after sign-in and sign-out). */
export async function setOwnerCookie(id: string, maxAgeDays = 180) {
  const jar = await cookies();
  jar.set(COOKIE, `${id}.${sign(id)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * maxAgeDays,
  });
}

export async function clearOwnerCookie() {
  (await cookies()).delete(COOKIE);
}

export function newId(prefix: string) {
  return `${prefix}_${crypto.randomBytes(9).toString("base64url")}`;
}
