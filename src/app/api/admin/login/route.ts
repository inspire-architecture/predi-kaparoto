import type { NextRequest } from "next/server";
import { setAdminCookie } from "@/lib/admin";
import { fail, sameOrigin } from "@/lib/http";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const fd = await req.formData();
  const ok = await setAdminCookie(String(fd.get("token") ?? ""));
  return Response.redirect(new URL(ok ? "/admin" : "/admin?error=1", req.url), 303);
}
