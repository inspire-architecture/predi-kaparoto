import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { config } from "@/lib/config";
import { getStore } from "@/lib/store";
import { recordConsent } from "@/lib/consent";
import { fail, json } from "@/lib/http";

/**
 * GoHighLevel → server: an unsubscribe or DND change from a workflow webhook.
 * Authenticated with a shared secret header. It can only take consent away;
 * nothing received here can switch offers on.
 */
export async function POST(req: NextRequest) {
  const secret = config.ghl?.webhookSecret;
  const got = req.headers.get("x-imot-secret") ?? "";
  if (!secret || got.length !== secret.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(secret))) return fail("forbidden", 403);
  const b = await req.json().catch(() => ({}));
  const userId = typeof b.external_user_id === "string" ? b.external_user_id : "";
  const channel = b.channel === "sms" ? "sms" : b.channel === "email" ? "email" : null;
  if (!userId || !channel || b.opt_out !== true) return fail("bad request", 400);
  if (!(await (await getStore()).getAccount(userId))) return json({ ok: true }); // unknown id: nothing to reveal
  await recordConsent(userId, channel, false, "ghl");
  return json({ ok: true });
}
