import type { NextRequest } from "next/server";
import { LoginError, parseSignup, requestLogin } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { fail, json, sameOrigin } from "@/lib/http";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const b = await req.json().catch(() => ({}));
  const { email, next } = b;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (await (await getStore()).hitRateLimit(`login:${ip}`, 900, 20)) return fail("Твърде много опити. Опитай по-късно.", 429);
  try {
    const r = await requestLogin(String(email ?? ""), next, parseSignup(b));
    return json(r.sent ? { sent: true } : { sent: false, demoLink: r.demoLink });
  } catch (e) {
    if (e instanceof LoginError) return fail(e.message, e.status);
    console.error("[auth] login request failed", e instanceof Error ? e.message.slice(0, 60) : "unknown");
    return fail("Входът по имейл временно не е наличен.", 503);
  }
}
