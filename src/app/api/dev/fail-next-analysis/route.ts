import type { NextRequest } from "next/server";
import { config } from "@/lib/config";
import { getStore } from "@/lib/store";
import { isAdmin } from "@/lib/admin";
import { fail, json } from "@/lib/http";

/** Local/admin test switch: makes the next analysis fail once (to exercise retry without new payment). */
export async function POST(req: NextRequest) {
  if (!config.simulationAllowed || !(await isAdmin(req))) return fail("Не е намерено", 404);
  await (await getStore()).setFlag("fail_next_analysis", true);
  return json({ ok: true });
}
