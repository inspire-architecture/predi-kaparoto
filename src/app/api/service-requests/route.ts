import type { NextRequest } from "next/server";
import { getStore } from "@/lib/store";
import { getVisibleProperty } from "@/lib/access";
import { ensureOwnerId, newId } from "@/lib/session";
import { findForbiddenPersonalData } from "@/lib/pii";
import { fail, json, sameOrigin } from "@/lib/http";

/** Lawyer check / on-site visit: a request for a quote. No payment here. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const b = await req.json().catch(() => ({}));
  const type = b.type === "onsite" ? "onsite" : b.type === "lawyer" ? "lawyer" : null;
  const email = typeof b.email === "string" ? b.email.trim().slice(0, 120) : "";
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 600) : "";
  if (!type) return fail("Избери вид заявка");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Невалиден имейл");
  const pii = findForbiddenPersonalData(note);
  if (pii) return fail(pii);
  const owner = await ensureOwnerId();
  const p = await getVisibleProperty(String(b.propertyId ?? ""), owner);
  if (!p) return fail("Имотът не е намерен", 404);
  await (await getStore()).insertServiceRequest({
    id: newId("srq"), ownerId: owner, propertyId: p.id, type, note, contactEmail: email, status: "awaiting_quote", createdAt: new Date().toISOString(),
  });
  return json({ ok: true });
}
