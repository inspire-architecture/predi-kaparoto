import type { NextRequest } from "next/server";
import { getStore } from "@/lib/store";
import { getVisibleProperty } from "@/lib/access";
import { ensureOwnerId, newId } from "@/lib/session";
import { findForbiddenPersonalData } from "@/lib/pii";
import { fail, json, sameOrigin } from "@/lib/http";
import { packageById } from "@/lib/packages";
import type { ServiceRequest } from "@/lib/types";

/** A request for a step of the ladder. Nothing is paid here: we confirm price and time first. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const b = await req.json().catch(() => ({}));
  const raw = b.type === "lawyer" ? "pre_deposit" : String(b.type ?? "");
  const step = packageById(raw);
  if (!step || !step.requestable) return fail("Избери услуга");
  const type = step.id as ServiceRequest["type"];
  const email = typeof b.email === "string" ? b.email.trim().slice(0, 120) : "";
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 600) : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Невалиден имейл");
  const pii = findForbiddenPersonalData(note);
  if (pii) return fail(pii);

  let areaM2: number | undefined;
  if (b.areaM2 !== undefined && b.areaM2 !== "") {
    areaM2 = Number(b.areaM2);
    if (!Number.isFinite(areaM2) || areaM2 < 10 || areaM2 > 1000) return fail("Невалидна площ");
  }
  if (step.needsArea && areaM2 === undefined) return fail("Въведи площта на жилището");
  // Independence: we offer a design project only once the purchase is agreed,
  // so the architect who checks a property has no stake in the buyer buying it.
  if (step.needsContract && b.hasPreliminaryContract !== true) {
    return fail("Проект предлагаме след подписан предварителен договор или след покупка. Дотогава виж „Втори бюджет“.");
  }

  const owner = await ensureOwnerId();
  let propertyId: string | undefined;
  if (b.propertyId) {
    const p = await getVisibleProperty(String(b.propertyId), owner);
    if (!p) return fail("Имотът не е намерен", 404);
    propertyId = p.id;
  } else if (step.needsProperty && !note) {
    return fail("Посочи имота: линк към обявата или кратко описание");
  }

  await (await getStore()).insertServiceRequest({
    id: newId("srq"), ownerId: owner, propertyId, type, areaM2, hasPreliminaryContract: b.hasPreliminaryContract === true || undefined,
    note, contactEmail: email, status: "awaiting_quote", createdAt: new Date().toISOString(),
  });
  return json({ ok: true });
}
