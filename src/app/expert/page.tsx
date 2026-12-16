import { notFound } from "next/navigation";
import { currentAccount } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { reviewsFor } from "@/lib/expert";
import { ReportView } from "@/components/ReportView";
import { ReviewForm } from "@/components/AccountActions";
import { fmtDate } from "@/components/ui";

export const metadata = { title: "Случаи за преглед — Преди капарото" };
const LABEL: Record<string, string> = { assigned: "възложен", in_review: "в преглед", approved: "одобрен" };

/** An expert sees only the cases assigned to them. Nobody else gets this page at all. */
export default async function ExpertPage() {
  const actor = await currentAccount();
  if (!actor || (actor.role !== "expert" && actor.role !== "admin")) notFound();
  const store = await getStore();
  const reviews = await reviewsFor(actor);
  const items = await Promise.all(reviews.map(async (r) => {
    const order = r.orderId ? await store.getOrder(r.orderId) : null;
    return { r, order, property: order ? await store.getProperty(order.propertyId) : null, report: order ? await store.getReportByOrder(order.id) : null, files: order ? await store.listFiles(order.id) : [] };
  }));
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div><p className="eyebrow">Архитект</p><h1 className="display mt-2 text-3xl">Случаи за преглед</h1></div>
      {items.length === 0 && <p className="card p-5 text-sm text-ink-soft">Няма възложени случаи.</p>}
      {items.map(({ r, order, property, report, files }) => (
        <details key={r.id} className="card bg-surface p-5" data-testid="review-case" open={r.status !== "approved"}>
          <summary className="cursor-pointer font-semibold">{property?.title ?? "Имот"} · {LABEL[r.status ?? ""] ?? r.status} · {fmtDate(r.createdAt)}</summary>
          <div className="mt-4 space-y-4">
            {order?.needs.architectQuestion && <p className="bg-brand-soft p-3 text-sm text-brand-ink">Въпрос на купувача: {order.needs.architectQuestion}</p>}
            {files.length > 0 && <ul className="text-sm">{files.map((f) => <li key={f.id}><a className="text-brand underline" href={`/api/files/${f.id}`} target="_blank">{f.originalName}</a></li>)}</ul>}
            <ReviewForm id={r.id} opinion={String((r.data as { opinion?: string }).opinion ?? "")} status={r.status ?? ""} />
            {report && <details><summary className="cursor-pointer text-sm underline">Автоматичен доклад</summary><div className="mt-3"><ReportView report={report} /></div></details>}
          </div>
        </details>
      ))}
    </div>
  );
}
