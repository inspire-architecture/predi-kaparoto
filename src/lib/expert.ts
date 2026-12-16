import "server-only";
import { getStore } from "./store";
import { audit, cost } from "./ops";
import { publish } from "./report/run";
import type { Account } from "./types";

export class ExpertError extends Error { constructor(public status: 400 | 403 | 404, message: string) { super(message); } }

const canSee = (actor: Account, expertId: unknown) => actor.role === "admin" || (actor.role === "expert" && expertId === actor.id);

/** Reviews an expert may see: only the ones assigned to them (admins see all). */
export async function reviewsFor(actor: Account) {
  if (actor.role !== "expert" && actor.role !== "admin") return [];
  const rows = await (await getStore()).listRows("expert_reviews");
  return rows.filter((r) => canSee(actor, (r.data as { expertId?: string }).expertId));
}

/** assigned → in_review → approved. Approval is what unlocks a Premium report; it is recorded with who and when. */
export async function reviewAction(actor: Account, reviewId: string, action: "start" | "save" | "approve", opinion?: string, minutes?: number) {
  const store = await getStore();
  const r = await store.getRow("expert_reviews", reviewId);
  if (!r) throw new ExpertError(404, "Не е намерено");
  if (!canSee(actor, (r.data as { expertId?: string }).expertId)) throw new ExpertError(403, "Случаят не е възложен на теб");
  if (r.status === "approved") throw new ExpertError(400, "Вече е одобрено");
  const text = (opinion ?? (r.data as { opinion?: string }).opinion ?? "").trim().slice(0, 6000);
  if (action === "start") {
    await store.casRow("expert_reviews", r.id, ["assigned"], "in_review", { startedAt: new Date().toISOString() });
  } else if (action === "save") {
    await store.updateRow("expert_reviews", { ...r, status: r.status === "assigned" ? "in_review" : r.status, data: { ...r.data, opinion: text } });
  } else {
    if (text.length < 50) throw new ExpertError(400, "Становището е твърде кратко, за да се одобри");
    const now = new Date().toISOString();
    const done = await store.casRow("expert_reviews", r.id, ["assigned", "in_review"], "approved", { opinion: text, approvedBy: actor.id, approvedAt: now, minutes: minutes ?? null });
    if (!done) throw new ExpertError(400, "Вече е одобрено");
    const report = await store.getReportByOrder(r.orderId!);
    if (report) await store.updateReport({ ...report, version: (report.version ?? 1) + 1, extras: { ...(report.extras ?? { missing: [], viewingQuestions: [] }), expertOpinion: { text, approvedBy: actor.email, approvedAt: now } } });
    const rate = Number(process.env.EXPERT_RATE_EUR_PER_HOUR);
    await cost(r.orderId!, "expert", minutes && Number.isFinite(rate) && rate > 0 ? Math.round((minutes / 60) * rate * 100) : null, { minutes: minutes ?? null });
    await publish(r.orderId!);
  }
  await audit(`${actor.role}:${actor.id}`, `expert_review_${action}`, reviewId, { orderId: r.orderId });
}
