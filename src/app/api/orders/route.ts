import type { NextRequest } from "next/server";
import { getStore } from "@/lib/store";
import { getVisibleProperty } from "@/lib/access";
import { ensureOwnerId, newId } from "@/lib/session";
import { assessReadiness } from "@/lib/readiness";
import { collectFiles, InputError, parseArea, parseCadastral, parseNeeds } from "@/lib/orderInput";
import { track } from "@/lib/analytics";
import { fail, json, sameOrigin } from "@/lib/http";
import type { BuyerContext, Order } from "@/lib/types";
import { activity } from "@/lib/ops";
import { crmEvent } from "@/lib/crm/outbox";

function parseContext(fd: FormData): BuyerContext {
  const pick = <T extends string>(k: string, allowed: readonly T[]): T | null => (allowed as readonly string[]).includes(String(fd.get(k))) ? (String(fd.get(k)) as T) : null;
  const b = Number(String(fd.get("totalBudget") ?? "").replace(/[\s,]/g, ""));
  return {
    purpose: pick("purpose", ["home", "investment", "other"] as const),
    totalBudgetEur: Number.isFinite(b) && b >= 10000 && b <= 10_000_000 ? Math.round(b) : null,
    renovation: pick("renovation", ["none", "cosmetic", "partial", "complete", "new_finish"] as const),
  };
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 85 * 1024 * 1024) return fail("Твърде голяма заявка", 413);
  let fd: FormData;
  try { fd = await req.formData(); } catch { return fail("Невалидна форма"); }

  const ownerId = await ensureOwnerId();
  if (await (await getStore()).hitRateLimit(`orders:${ownerId}`, 3600, 30)) return fail("Твърде много чернови за кратко време. Опитай по-късно.", 429);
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
      context: parseContext(fd), paymentState: "none", inputVersion: 1,
    };
    await store.insertOrder(order);
    for (const f of files) await store.insertFile(f);
    await activity("draft_created", { ownerId, orderId });
    if (readiness.ready) await activity("data_confirmed", { ownerId, orderId });
    await crmEvent("imot_draft", { ownerId, orderId });
    await track("check_started");
    return json({ orderId, ready: readiness.ready });
  } catch (e) {
    if (e instanceof InputError) return fail(e.message);
    console.error("[orders] create failed", e instanceof Error ? e.message.slice(0, 80) : "unknown");
    return fail("Временна грешка. Опитай отново.", 500);
  }
}
