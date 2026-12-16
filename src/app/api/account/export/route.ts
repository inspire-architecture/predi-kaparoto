import { currentAccount } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { fail } from "@/lib/http";

/** Everything we hold about the signed-in user, as one JSON file. Files are listed, not embedded. */
export async function GET() {
  const account = await currentAccount();
  if (!account) return fail("Нужен е вход", 401);
  const store = await getStore();
  const orders = await store.listOrdersByOwner(account.id);
  const out = {
    exportedAt: new Date().toISOString(), account,
    consents: await store.listRows("consent_events", { ownerId: account.id }),
    orders: await Promise.all(orders.map(async (o) => ({
      order: o, payments: await store.listPayments(o.id),
      files: (await store.listFiles(o.id)).map((f) => ({ id: f.id, name: f.originalName, kind: f.kind, size: f.size })),
      report: o.status === "report_ready" ? await store.getReportByOrder(o.id) : null,
    }))),
    crm: (await store.getRowByUniq("crm_contacts", `user:${account.id}`))?.data ?? null,
  };
  return new Response(JSON.stringify(out, null, 2), { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": 'attachment; filename="moite-danni.json"', "cache-control": "private, no-store" } });
}
