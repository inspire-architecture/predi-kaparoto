import "server-only";
import { getStore } from "./store";
import { serviceTask, type Row } from "./ops";
import { processOrder } from "./report/run";
import { reconcileCrm, syncOutboxRow } from "./crm/sync";
import { sendReportReadyEmail } from "./email";

export const MAX_JOB_ATTEMPTS = 5;
const LOCK_SECONDS = 300;
const backoffMs = (attempt: number) => Math.min(60_000 * 2 ** (attempt - 1), 3_600_000); // 1, 2, 4, 8 min … max 1 h

type Outcome = "done" | "retry" | "dead";

async function handle(job: Row): Promise<Outcome> {
  const d = job.data as { kind: string; orderId?: string; outboxId?: string };
  switch (d.kind) {
    case "analyze_order": {
      const r = await processOrder(d.orderId!);
      return r === "retry" ? "retry" : "done"; // not_paid / refunded / needs_attention end the job without paid work
    }
    case "crm_sync": {
      const r = await syncOutboxRow(d.outboxId!);
      return r === "retry" ? "retry" : "done";
    }
    case "notify_ready": {
      const store = await getStore();
      const o = await store.getOrder(d.orderId!);
      const a = o ? await store.getAccount(o.ownerId) : null;
      if (o && a && !a.deletedAt) await sendReportReadyEmail(a.email, o.id);
      return "done";
    }
    case "reconcile": await reconcileCrm(); return "done";
    default: return "dead";
  }
}

/**
 * Claims due jobs under a lock and runs them. Called by the worker endpoint
 * (cron), by `npm run worker`, and while a buyer's order page is polling.
 * A job that keeps failing is parked as "dead" and shown in admin.
 */
export async function runJobs(o: { limit?: number; budgetMs?: number } = {}): Promise<{ ran: number; done: number; retried: number; dead: number }> {
  const store = await getStore();
  const started = Date.now();
  const stats = { ran: 0, done: 0, retried: 0, dead: 0 };
  while (Date.now() - started < (o.budgetMs ?? 50_000)) {
    const jobs = await store.claimJobs(new Date().toISOString(), o.limit ?? 5, LOCK_SECONDS);
    if (!jobs.length) break;
    for (const job of jobs) {
      stats.ran++;
      let out: Outcome;
      try { out = await handle(job); } catch (e) {
        console.error(`[jobs] job=${job.id} failed code=${e instanceof Error ? e.message.slice(0, 40).replace(/[^\w:-]/g, "_") : "unknown"}`);
        out = "retry";
      }
      const attempts = (job.data as { attempts?: number }).attempts ?? 1;
      if (out === "retry" && attempts >= MAX_JOB_ATTEMPTS) out = "dead";
      if (out === "done") { await store.casRow("jobs", job.id, ["running"], "done", { finishedAt: new Date().toISOString() }); stats.done++; }
      else if (out === "retry") { await store.casRow("jobs", job.id, ["running"], "queued", { runAfter: new Date(Date.now() + backoffMs(attempts)).toISOString() }); stats.retried++; }
      else {
        await store.casRow("jobs", job.id, ["running"], "dead", { finishedAt: new Date().toISOString() });
        if (job.orderId && job.ownerId && (job.data as { kind: string }).kind === "analyze_order") await serviceTask(job.orderId, job.ownerId, "job_dead");
        stats.dead++;
      }
    }
  }
  return stats;
}
