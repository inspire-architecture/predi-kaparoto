import type { NextRequest } from "next/server";
import { getStore } from "@/lib/store";
import { getVisibleProperty } from "@/lib/access";
import { ensureOwnerId, newId } from "@/lib/session";
import { assessReadiness } from "@/lib/readiness";
import { collectFiles, InputError, parseArea, parseCadastral, parseNeeds } from "@/lib/orderInput";
import { track } from "@/lib/analytics";
import { fail, json, sameOrigin } from "@/lib/http";
import type { Order } from "@/lib/types";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 85 * 1024 * 1024) return fail("Твърде голяма заявка", 413);
  let fd: FormData;
  try { fd = await req.formData(); } catch { return fail("Невалидна форма"); }

  const ownerId = await ensureOwnerId();
  const propertyId = String(fd.get("propertyId") ?? "");
  const property = await getVisibleProperty(propertyId, ownerId);
  if (!property) return fail("Имотът не е намерен", 404);

  try {
    const needs = parseNeeds(fd);
    const cadastralId = parseCadastral(fd) ?? property.cadastralId;
    const declaredAreaNet = parseArea(fd);
    const store = await getStore();
    const saveFiles = await collectFiles(fd, 0);
    const now = new Date().toISOString();
    const orderId = newId("ord");
    const files = await saveFiles(ownerId, orderId);
    const readiness = assessReadiness({ property, files, needs, cadastralId, declaredAreaNet });
    const order: Order = {
      id: orderId, ownerId, propertyId: property.id, status: readiness.ready ? "awaiting_payment" : "draft",
      needs, cadastralId, declaredAreaNet, fileIds: files.map((f) => f.id), readiness, analysisAttempts: 0, createdAt: now, updatedAt: now,
    };
    await store.insertOrder(order);
    for (const f of files) await store.insertFile(f);
    if (needs.architectQuestion) {
      await store.upsertArchitectRequest({ id: newId("arc"), orderId, ownerId, question: needs.architectQuestion, status: "awaiting_payment", createdAt: now });
    }
    await track("check_started");
    return json({ orderId, ready: readiness.ready });
  } catch (e) {
    if (e instanceof InputError) return fail(e.message);
    console.error("[orders] create failed", e instanceof Error ? e.message.slice(0, 80) : "unknown");
    return fail("Временна грешка. Опитай отново.", 500);
  }
}
