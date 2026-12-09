import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { config } from "./config";

const COOKIE = "pk_admin";
const digest = (t: string) => crypto.createHash("sha256").update(`pk-admin:${t}`).digest("hex");

export async function isAdmin(req?: NextRequest): Promise<boolean> {
  const token = config.adminToken;
  if (!token) return false;
  const header = req?.headers.get("x-admin-token");
  if (header && safeEq(header, token)) return true;
  const v = (await cookies()).get(COOKIE)?.value;
  return !!v && safeEq(v, digest(token));
}

export async function setAdminCookie(input: string): Promise<boolean> {
  const token = config.adminToken;
  if (!token || !safeEq(input, token)) return false;
  (await cookies()).set(COOKIE, digest(token), { httpOnly: true, sameSite: "strict", path: "/", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 8 });
  return true;
}

function safeEq(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
