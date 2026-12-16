import type { NextRequest } from "next/server";
import { currentAccount } from "@/lib/auth";
import { ExpertError, reviewAction } from "@/lib/expert";
import { fail, json, sameOrigin } from "@/lib/http";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const actor = await currentAccount();
  if (!actor || (actor.role !== "expert" && actor.role !== "admin")) return fail("Не е намерено", 404);
  const { id } = await ctx.params;
  const b = await req.json().catch(() => ({}));
  const action = b.action === "approve" ? "approve" : b.action === "start" ? "start" : "save";
  try {
    await reviewAction(actor, id, action, typeof b.opinion === "string" ? b.opinion : undefined, Number(b.minutes) > 0 ? Math.min(Number(b.minutes), 1200) : undefined);
    return json({ ok: true });
  } catch (e) {
    if (e instanceof ExpertError) return fail(e.message, e.status);
    throw e;
  }
}
