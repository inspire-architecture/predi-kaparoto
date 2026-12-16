import type { NextRequest } from "next/server";
import { currentAccount } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { recordConsent } from "@/lib/consent";
import { fail, json, sameOrigin } from "@/lib/http";

/** A signed-in user changes only their own consents, per channel. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const account = await currentAccount();
  if (!account) return fail("Нужен е вход", 401);
  const b = await req.json().catch(() => ({}));
  const digits = String(b.phone ?? "").replace(/[^\d+]/g, "");
  const phone = /^\+?\d{8,15}$/.test(digits) ? digits : account.phone;
  if (b.sms === true && !phone) return fail("За оферти по SMS е нужен телефон.");
  if (phone !== account.phone) await (await getStore()).upsertAccount({ ...account, phone });
  if (typeof b.email === "boolean") await recordConsent(account.id, "email", b.email, "settings");
  if (typeof b.sms === "boolean") await recordConsent(account.id, "sms", b.sms, "settings");
  return json({ ok: true });
}
