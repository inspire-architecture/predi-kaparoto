import { NextResponse, type NextRequest } from "next/server";
import { completeLogin } from "@/lib/auth";
import { fail, sameOrigin } from "@/lib/http";

/** POST from the confirmation page, so link scanners in mail clients cannot burn the one-time token. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const fd = await req.formData();
  const next = await completeLogin(String(fd.get("token") ?? ""));
  return NextResponse.redirect(new URL(next ?? "/login?expired=1", req.url), 303);
}
