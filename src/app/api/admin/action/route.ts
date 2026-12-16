import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/admin";
import { getStore } from "@/lib/store";
import { normalizeEmail } from "@/lib/auth";
import { audit, cost, enqueue } from "@/lib/ops";
import { fail, sameOrigin } from "@/lib/http";

/** Admin changes (form posts from /admin). Every one of them is written to the audit log. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  if (!(await isAdmin(req))) return fail("forbidden", 403);
  const f = await req.formData();
  const action = String(f.get("action") ?? "");
  const store = await getStore();
  const back = NextResponse.redirect(new URL(String(f.get("back") ?? "/admin").replace(/^(?!\/admin)/, "/admin"), req.url), 303);
  if (action === "set_role") {
    const email = normalizeEmail(String(f.get("email") ?? ""));
    const role = ["client", "expert", "admin"].includes(String(f.get("role"))) ? (String(f.get("role")) as "client" | "expert" | "admin") : null;
    const a = email ? await store.getAccountByEmail(email) : null;
    if (!a || !role) return fail("Няма такъв профил или роля");
    await store.upsertAccount({ ...a, role });
    await audit("admin", "set_role", a.id, { from: a.role ?? "client", to: role });
  } else if (action === "assign_review") {
    const r = await store.getRow("expert_reviews", String(f.get("id")));
    const email = normalizeEmail(String(f.get("email") ?? ""));
    const a = email ? await store.getAccountByEmail(email) : null;
    if (!r || !a || a.role !== "expert") return fail("Няма такъв случай или експерт");
    if (r.status === "approved") return fail("Вече е одобрено");
    await store.updateRow("expert_reviews", { ...r, data: { ...r.data, expertId: a.id } });
    await audit("admin", "assign_review", r.id, { expertId: a.id });
  } else if (action === "retry_job") {
    const j = await store.casRow("jobs", String(f.get("id")), ["dead", "queued"], "queued", { attempts: 0, runAfter: new Date().toISOString() });
    if (!j) return fail("Задачата не може да се пусне отново");
    await audit("admin", "retry_job", j.id, { kind: (j.data as { kind?: string }).kind });
  } else if (action === "retry_crm") {
    const o = await store.casRow("crm_outbox", String(f.get("id")), ["dead", "failed", "disabled"], "pending", { attempts: 0 });
    if (!o) return fail("Събитието не може да се пусне отново");
    await enqueue("crm_sync", `crm:${o.id}:retry:${Date.now()}`, { outboxId: o.id }, { ownerId: o.ownerId ?? undefined });
    await audit("admin", "retry_crm", o.id);
  } else if (action === "close_task") {
    const t = await store.casRow("service_tasks", String(f.get("id")), ["open"], "closed", { note: String(f.get("note") ?? "").slice(0, 300) });
    if (!t) return fail("Няма такава задача");
    await audit("admin", "close_task", t.id);
  } else if (action === "add_cost") {
    const orderId = String(f.get("orderId") ?? "");
    const eur = Number(String(f.get("eur") ?? "").replace(",", "."));
    const kind = ["service", "expert", "payment_fee"].includes(String(f.get("kind"))) ? (String(f.get("kind")) as "service" | "expert" | "payment_fee") : "service";
    if (!(await store.getOrder(orderId)) || !Number.isFinite(eur) || eur < 0 || eur > 5000) return fail("Невалидна поръчка или сума");
    await cost(orderId, kind, Math.round(eur * 100), { manual: true, note: String(f.get("note") ?? "").slice(0, 200) });
    await audit("admin", "add_cost", orderId, { kind, cents: Math.round(eur * 100) });
  } else return fail("Невалидно действие");
  return back;
}
