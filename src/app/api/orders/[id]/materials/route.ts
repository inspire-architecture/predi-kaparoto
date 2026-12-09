import type { NextRequest } from "next/server";
import { getStore } from "@/lib/store";
import { getOwnedOrder } from "@/lib/access";
import { currentOwnerId } from "@/lib/session";
import { assessReadiness } from "@/lib/readiness";
import { collectFiles, InputError, parseArea, parseCadastral, parseNeeds } from "@/lib/orderInput";
import { fail, json, sameOrigin } from "@/lib/http";

/** Add the missing plan/size/needs to a draft order, then re-check readiness. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const { id } = await ctx.params;
  const order = await getOwnedOrder(id, await currentOwnerId());
  if (!order) return fail("Не е намерено", 404);
  if (order.status !== "draft" && order.status !== "awaiting_payment") return fail("Поръчката вече е платена");
  const store = await getStore();
  const property = await store.getProperty(order.propertyId);
  if (!property) return fail("Не е намерено", 404);
  try {
    const fd = await req.formData();
    const extraNeeds = parseNeeds(fd);
    const existing = await store.listFiles(order.id);
    const save = await collectFiles(fd, existing.length);
    const newFiles = await save(order.ownerId, order.id);
    for (const f of newFiles) await store.insertFile(f);
    const files = [...existing, ...newFiles];
    const needs = {
      mustHave: [...new Set([...order.needs.mustHave, ...extraNeeds.mustHave])],
      niceToHave: order.needs.niceToHave,
      notes: extraNeeds.notes || order.needs.notes,
      architectQuestion: order.needs.architectQuestion,
    };
    const cadastralId = parseCadastral(fd) ?? order.cadastralId;
    const declaredAreaNet = parseArea(fd) ?? order.declaredAreaNet;
    const readiness = assessReadiness({ property, files, needs, cadastralId, declaredAreaNet });
    await store.updateOrder({
      ...order, needs, cadastralId, declaredAreaNet, fileIds: files.map((f) => f.id), readiness,
      status: readiness.ready ? "awaiting_payment" : "draft", updatedAt: new Date().toISOString(),
    });
    return json({ ready: readiness.ready });
  } catch (e) {
    if (e instanceof InputError) return fail(e.message);
    return fail("Временна грешка. Опитай отново.", 500);
  }
}
