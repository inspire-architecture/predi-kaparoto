import Link from "next/link";
import { redirect } from "next/navigation";
import { currentAccount } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { fmtDate } from "@/components/ui";
import { formatEur } from "@/lib/config";
import { LogoutButton } from "@/components/LoginForm";
import type { OrderStatus, Payment } from "@/lib/types";

export const metadata = { title: "Профил — Преди капарото" };

const ORDER_LABEL: Record<OrderStatus, string> = {
  draft: "Липсват материали",
  awaiting_payment: "Готово за плащане",
  paid: "Платено",
  processing: "Анализ в процес",
  report_ready: "Докладът е готов",
  analysis_failed: "Анализът не завърши",
};

const PROVIDER_LABEL: Record<Payment["provider"], string> = {
  stripe_test: "Stripe, тестов режим",
  simulated: "симулирано (демо)",
};

export default async function AccountPage() {
  const account = await currentAccount();
  if (!account) redirect("/login?next=/account");
  const store = await getStore();
  const orders = (await store.listOrdersByOwner(account.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const rows = await Promise.all(orders.map(async (o) => ({
    order: o,
    property: await store.getProperty(o.propertyId),
    payments: await store.listPayments(o.id),
  })));
  const payments = rows.flatMap((r) => r.payments.map((p) => ({ p, title: r.property?.title ?? "Имот" })))
    .sort((a, b) => b.p.createdAt.localeCompare(a.p.createdAt));
  const paidTotal = payments.filter((x) => x.p.status === "paid").reduce((s, x) => s + x.p.amountCents, 0);

  return (
    <div className="mx-auto max-w-[1180px] space-y-3">
      <section className="card flex flex-wrap items-end justify-between gap-6 p-8 sm:p-10">
        <div>
          <p className="eyebrow">Профил</p>
          <h1 className="display mt-3 text-3xl sm:text-4xl">Здравей</h1>
          <p className="mt-2 text-sm text-ink-soft" data-testid="account-email">{account.email}</p>
        </div>
        <LogoutButton />
      </section>

      <section className="card p-6 sm:p-8">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-medium">Проверки</h2>
          <Link href="/?go=1#search" className="text-sm underline">Нова проверка ↗</Link>
        </div>
        {rows.length === 0 ? (
          <p className="mt-4 text-sm text-ink-soft">Още нямаш проверки. Започни от търсенето и избери имот.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line" data-testid="account-orders">
            {rows.map(({ order, property }) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div>
                  <p className="font-medium">{property?.title ?? "Имот"}</p>
                  <p className="text-xs text-ink-faint">Създадена {fmtDate(order.createdAt)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`pill ${order.status === "report_ready" ? "bg-brand-soft text-brand-ink" : "bg-panel text-ink-soft"}`}>
                    {ORDER_LABEL[order.status]}
                  </span>
                  <Link href={`/orders/${order.id}`} className="btn-secondary px-4 py-2 text-sm">Отвори ↗</Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-6 sm:p-8">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-medium">Плащания</h2>
          {paidTotal > 0 && <p className="text-sm text-ink-soft">Платено общо: <b className="text-ink">{formatEur(paidTotal)}</b></p>}
        </div>
        {payments.length === 0 ? (
          <p className="mt-4 text-sm text-ink-soft">Няма плащания. Плаща се еднократно за конкретен доклад, без абонамент.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm" data-testid="account-payments">
              <thead className="text-xs text-ink-faint">
                <tr><th className="py-2 font-normal">Дата</th><th className="font-normal">Услуга</th><th className="font-normal">Сума</th><th className="font-normal">Начин</th><th className="font-normal">Статус</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {payments.map(({ p, title }) => (
                  <tr key={p.id}>
                    <td className="py-3">{fmtDate(p.paidAt ?? p.createdAt)}</td>
                    <td>{p.kind === "report" ? "Доклад" : "Преглед от архитект"} · <span className="text-ink-soft">{title}</span></td>
                    <td>{formatEur(p.amountCents)}</td>
                    <td className="text-ink-soft">{PROVIDER_LABEL[p.provider]}</td>
                    <td>{p.status === "paid" ? <span className="pill bg-brand-soft text-brand-ink">платено</span> : <span className="pill bg-panel text-ink-soft">незавършено</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-4 text-xs text-ink-faint">Реални плащания не са активирани. Картови данни не минават през нашия сървър.</p>
      </section>
    </div>
  );
}
