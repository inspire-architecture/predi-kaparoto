import type { NextRequest } from "next/server";
import { LoginError, requestLogin } from "@/lib/auth";
import { fail, json, sameOrigin } from "@/lib/http";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const { email, next } = await req.json().catch(() => ({}));
  try {
    const r = await requestLogin(String(email ?? ""), next);
    return json(r.sent ? { sent: true } : { sent: false, demoLink: r.demoLink });
  } catch (e) {
    if (e instanceof LoginError) return fail(e.message, e.status);
    console.error("[auth] login request failed", e instanceof Error ? e.message.slice(0, 60) : "unknown");
    return fail("Входът по имейл временно не е наличен.", 503);
  }
}
