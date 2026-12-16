import { config } from "@/lib/config";
import type { NextRequest } from "next/server";
import { getStore } from "@/lib/store";
import { currentAccount } from "@/lib/auth";
import { fail, json, sameOrigin } from "@/lib/http";
import { MAX_PENDING_PER_ACCOUNT, parseSubmission } from "@/lib/submissions";

/** Free listing by an owner or agency. Kept private until an admin reviews it. */
export async function POST(req: NextRequest) {
  if (!config.catalogEnabled) return fail("Не е намерено", 404);
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const account = await currentAccount();
  if (!account) return json({ error: "Влез, за да листваш имот", login: "/login?next=/list-property" }, 401);
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return fail("Невалидни данни");
  const parsed = parseSubmission(b as Record<string, unknown>, account);
  if (!parsed.ok) return fail(parsed.error);
  const store = await getStore();
  const pending = (await store.listSubmissionsByOwner(account.id)).filter((x) => x.status === "pending_review").length;
  if (pending >= MAX_PENDING_PER_ACCOUNT) return fail(`Имаш ${pending} обяви, които чакат преглед. Изчакай ги, преди да добавиш нова.`, 429);
  await store.insertSubmission(parsed.value);
  return json({ id: parsed.value.id, status: parsed.value.status });
}
