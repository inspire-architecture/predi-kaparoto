import type { NextRequest } from "next/server";
import { getStore } from "@/lib/store";
import { canReadOrderAs } from "@/lib/access";
import { currentOwnerId } from "@/lib/session";
import { renderReportPdf } from "@/lib/report/pdf";
import { fail } from "@/lib/http";

/** PDF of a published report. The owner gets it only once the order is ready (Premium: after approval). */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const store = await getStore();
  const order = await store.getOrder(id);
  const as = order ? await canReadOrderAs(order, await currentOwnerId()) : null;
  if (!order || !as) return fail("Не е намерено", 404);
  if (as === "owner" && order.status !== "report_ready") return fail("Не е намерено", 404);
  const report = await store.getReportByOrder(id);
  if (!report) return fail("Не е намерено", 404);
  const property = await store.getProperty(order.propertyId);
  const pdf = await renderReportPdf(report, { title: property?.title ?? "Имот", orderId: order.id });
  return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="analiz-${order.id}.pdf"`, "cache-control": "private, no-store" } });
}
