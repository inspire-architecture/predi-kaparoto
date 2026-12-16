import type { NextRequest } from "next/server";
import { currentAccount } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { clearOwnerCookie } from "@/lib/session";
import { audit, row } from "@/lib/ops";
import { recordConsent } from "@/lib/consent";
import { fail, json, sameOrigin } from "@/lib/http";

/**
 * Deletion request. Consents are withdrawn and sign-in is closed at once; an
 * operator then removes the files and personal fields (payment records stay
 * for the legally required period). See docs/PRIVACY_OPS_BG.md.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const account = await currentAccount();
  if (!account) return fail("Нужен е вход", 401);
  const store = await getStore();
  await recordConsent(account.id, "email", false, "settings");
  await recordConsent(account.id, "sms", false, "settings");
  await store.upsertAccount({ ...account, deletedAt: new Date().toISOString() });
  await store.insertRow("service_tasks", row({ ownerId: account.id, uniq: `erase:${account.id}`, status: "open", data: { reason: "erasure_request" } }));
  await audit(`client:${account.id}`, "erasure_requested", account.id);
  await clearOwnerCookie();
  return json({ ok: true });
}
