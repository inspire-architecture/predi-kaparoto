import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { config } from "@/lib/config";
import { safeNext } from "@/lib/auth";
import { fail } from "@/lib/http";

/** Starts Google sign-in (authorization code flow). The form's choices travel in a short-lived httpOnly cookie. */
export async function GET(req: NextRequest) {
  const g = config.google;
  if (!g) return fail("Входът с Google не е настроен", 404);
  const sp = req.nextUrl.searchParams;
  if (sp.get("terms") !== "1") return NextResponse.redirect(new URL("/login?terms=1", req.url), 303);
  const state = crypto.randomBytes(24).toString("base64url");
  const payload = { state, next: safeNext(sp.get("next")), emailOptIn: sp.get("email") === "1" };
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({ client_id: g.id, redirect_uri: `${config.appUrl}/api/auth/google/callback`, response_type: "code", scope: "openid email", state, prompt: "select_account" }).toString();
  const res = NextResponse.redirect(url, 303);
  res.cookies.set("pk_g", Buffer.from(JSON.stringify(payload)).toString("base64url"), { httpOnly: true, sameSite: "lax", secure: config.isProduction, path: "/api/auth/google", maxAge: 600 });
  return res;
}
