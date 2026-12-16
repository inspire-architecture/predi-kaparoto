import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { config } from "@/lib/config";
import { enqueue } from "@/lib/ops";
import { runJobs } from "@/lib/jobs";
import { fail, json } from "@/lib/http";

export const maxDuration = 60;

function authorised(req: NextRequest) {
  const secret = config.workerSecret;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || got.length !== secret.length) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(secret));
}

/**
 * The worker tick. Called by a scheduler with `Authorization: Bearer WORKER_SECRET`
 * (Vercel Cron sends CRON_SECRET the same way). Each call also queues the
 * hourly CRM reconciliation once.
 */
async function tick(req: NextRequest) {
  if (!authorised(req)) return fail("forbidden", 403);
  await enqueue("reconcile", `reconcile:${new Date().toISOString().slice(0, 13)}`);
  return json(await runJobs({ limit: 5, budgetMs: 50_000 }));
}
export const GET = tick;
export const POST = tick;
