import { NextResponse, type NextRequest } from "next/server";
import { config } from "@/lib/config";
import { normalizeEmail, signIn } from "@/lib/auth";

/**
 * Google returns here. The code is exchanged server-to-server with Google over
 * TLS, so the id_token in that response is trusted; we still check audience,
 * issuer and that the email is verified.
 */
export async function GET(req: NextRequest) {
  const g = config.google;
  const bad = () => NextResponse.redirect(new URL("/login?expired=1", config.appUrl), 303);
  if (!g) return bad();
  let saved: { state: string; next: string; emailOptIn: boolean };
  try { saved = JSON.parse(Buffer.from(req.cookies.get("pk_g")?.value ?? "", "base64url").toString()); } catch { return bad(); }
  const sp = req.nextUrl.searchParams;
  if (!sp.get("code") || !saved.state || sp.get("state") !== saved.state) return bad();
  const tok = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ code: sp.get("code")!, client_id: g.id, client_secret: g.secret, redirect_uri: `${config.appUrl}/api/auth/google/callback`, grant_type: "authorization_code" }),
  }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  let claims: { aud?: string; iss?: string; email?: string; email_verified?: boolean; exp?: number } = {};
  try { claims = JSON.parse(Buffer.from(String(tok?.id_token ?? "").split(".")[1] ?? "", "base64url").toString()); } catch { return bad(); }
  const email = normalizeEmail(claims.email ?? "");
  if (claims.aud !== g.id || !["https://accounts.google.com", "accounts.google.com"].includes(claims.iss ?? "") || claims.email_verified !== true || !email || (claims.exp ?? 0) * 1000 < Date.now()) return bad();
  const account = await signIn(email, "google", { terms: true, emailOptIn: saved.emailOptIn === true, smsOptIn: false });
  if (!account) return bad();
  const res = NextResponse.redirect(new URL(saved.next || "/account", config.appUrl), 303);
  res.cookies.delete({ name: "pk_g", path: "/api/auth/google" });
  return res;
}
