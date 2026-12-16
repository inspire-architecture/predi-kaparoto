/**
 * npm run worker — a long-running worker for hosts without a scheduler (a VPS,
 * a container) and for local work. It claims jobs from the same queue as the
 * /api/worker/run endpoint; run either one, or both — the lock keeps them apart.
 */
import fs from "node:fs";
for (const f of [".env.local", ".env"]) if (fs.existsSync(f)) process.loadEnvFile(f);

const once = process.argv.includes("--once");
const { runJobs } = await import("../src/lib/jobs");
const { enqueue } = await import("../src/lib/ops");
let stop = false;
process.on("SIGINT", () => (stop = true));
process.on("SIGTERM", () => (stop = true));
do {
  await enqueue("reconcile", `reconcile:${new Date().toISOString().slice(0, 13)}`);
  const s = await runJobs({ limit: 5, budgetMs: 30_000 });
  if (s.ran) console.log(`[worker] ran=${s.ran} done=${s.done} retried=${s.retried} dead=${s.dead}`);
  if (!once && !stop) await new Promise((r) => setTimeout(r, 5000));
} while (!once && !stop);
