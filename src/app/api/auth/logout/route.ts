import type { NextRequest } from "next/server";
import { clearOwnerCookie } from "@/lib/session";
import { fail, json, sameOrigin } from "@/lib/http";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  await clearOwnerCookie();
  return json({ ok: true });
}
