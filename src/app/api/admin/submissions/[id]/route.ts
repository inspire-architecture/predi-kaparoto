import type { NextRequest } from "next/server";
import { getStore } from "@/lib/store";
import { isAdmin } from "@/lib/admin";
import { fail, sameOrigin } from "@/lib/http";
import { publishSubmission } from "@/lib/submissions";
import { NextResponse } from "next/server";

/** Admin review: publish or reject a listing submission (form POST from /admin). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  if (!(await isAdmin(req))) return fail("forbidden", 403);
  const { id } = await params;
  const store = await getStore();
  const sub = await store.getSubmission(id);
  if (!sub) return fail("Не е намерено", 404);
  const form = await req.formData().catch(() => null);
  const action = String(form?.get("action") ?? "");
  const note = String(form?.get("note") ?? "").trim().slice(0, 300) || undefined;
  if (sub.status !== "pending_review") return NextResponse.redirect(new URL("/admin#submissions", req.url), 303);
  if (action === "publish") {
    await store.updateSubmission({ ...(await publishSubmission(store, sub)), reviewNote: note });
  } else if (action === "reject") {
    if (!note) return fail("Напиши причина за отказа — подателят я вижда.");
    await store.updateSubmission({ ...sub, status: "rejected", reviewNote: note, reviewedAt: new Date().toISOString() });
  } else {
    return fail("Невалидно действие");
  }
  return NextResponse.redirect(new URL("/admin#submissions", req.url), 303);
}
