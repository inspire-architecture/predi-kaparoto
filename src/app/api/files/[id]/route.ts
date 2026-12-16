import type { NextRequest } from "next/server";
import { getStore } from "@/lib/store";
import { currentOwnerId } from "@/lib/session";
import { readPrivateFile } from "@/lib/uploads";
import { fail } from "@/lib/http";
import { canReadOrderAs } from "@/lib/access";

/** Private file download: only the owner, never cached publicly. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const owner = await currentOwnerId();
  const f = await (await getStore()).getFile(id);
  if (!f || !owner) return fail("Не е намерено", 404);
  if (f.ownerId !== owner) {
    // An expert may open files only of a case assigned to them.
    const order = f.orderId ? await (await getStore()).getOrder(f.orderId) : null;
    if (!order || !(await canReadOrderAs(order, owner))) return fail("Не е намерено", 404);
  }
  const data = await readPrivateFile(f.storagePath);
  return new Response(Buffer.from(data), {
    headers: {
      "content-type": f.mime,
      "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(f.originalName)}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
