import type { NextRequest } from "next/server";
import { track } from "@/lib/analytics";
import { fail, json, sameOrigin } from "@/lib/http";

/** Client-side steps only (saving happens in the browser). Everything else is tracked on the server. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const { name } = await req.json().catch(() => ({}));
  if (name !== "property_saved") return fail("unknown event");
  await track("property_saved");
  return json({ ok: true });
}
