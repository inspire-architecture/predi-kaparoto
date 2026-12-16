import Link from "next/link";
import { redirect } from "next/navigation";
import { currentAccount } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { currentConsent } from "@/lib/consent";
import { CATALOG, eurLabel } from "@/lib/catalog";
import { fmtDate } from "@/components/ui";
import { LogoutButton } from "@/components/LoginForm";
import { ConsentSettings } from "@/components/OrderActions";
import { DeleteAccountButton } from "@/components/AccountActions";
import type { Order, Payment } from "@/lib/types";

export const metadata = { title: "Моите анализи — Преди капарото" };

/** Groups shown to the buyer. Every status comes from the server record. */
const GROUPS: { key: string; title: string; is: (o: Order) => boolean }[] = [
  { key: "problem", title: "Нужно е внимание", is: (o) => o.status === "analysis_failed" || o.status === "needs_attention" },
  { key: "ready", title: "Готови", is: (o) => o.status === "report_ready" },
  { key: "expert", title: "При архитект", is: (o) => o.status === "expert_review" },
  { key: "processing", title: "Платени, в обработка", is: (o) => o.status === "paid" || o.status === "processing" },
  { key: "awaiting", title: "Очакват плащане", is: (o) => o.status === "awaiting_payment" },
  { key: "draft", title: "Чернови", is: (o) => o.status === "draft" },
  { key: "refunded", title: "Възстановени", is: (o) => o.status === "refunded" },
];
const PAY_LABEL: Record<Payment["status"], string> = { pending: "очаква плащане", paid: "платено", failed: "неуспешно", expired: "изтекло", partially_refunded: "частично възстановено", refunded: "възстановено" };
const PROVIDER_LABEL: Record<Payment["provider"], string> = { stripe_test: "Stripe, тестов режим", simulated: "симулирано (тест)" };

export default async function AccountPage() {
  const account = await currentAccount();
  if (!account) redirect("/login?next=/account");
  const store = await getStore();
  const orders = (await store.listOrdersByOwner(account.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const rows = await Promise.all(orders.map(async (o) => ({ order: o, property: await store.getProperty(o.propertyId), payments: await store.listPayments(o.id) })));
  const payments = rows.flatMap((r) => r.payments.filter((p) => p.status !== "expired").map((p) => ({ p, title: r.property?.title ?? "Имот" }))).sort((a, b) => b.p.createdAt.localeCompare(a.p.createdAt));
  const consent = await currentConsent(account.id);

  return (
    <div className="mx-auto max-w-[1180px] space-y-3">
      <section className="card flex flex-wrap items-end justify-between gap-6 p-6 sm:p-10">
        <div>
          <p className="eyebrow">Профил</p>
          <h1 className="display mt-3 text-3xl sm:text-4xl">Моите анализи</h1>
          <p className="mt-2 text-sm text-ink-soft" data-testid="account-email">{account.email}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          {(account.role === "expert" || account.role === "admin") && <Link href="/expert" className="btn-secondary">Случаи за преглед</Link>}
          <Link href="/analyze" className="btn-primary">Нов анализ</Link>
          <LogoutButton />
        </div>
      </section>

      {rows.length === 0 && <section className="card p-6 text-sm text-ink-soft">Още нямаш анализи. <Link className="text-brand underline" href="/analyze">Започни с линк към обява</Link>.</section>}
      <div data-testid="account-orders" className="space-y-3">
        {GROUPS.map((g) => {
          const list = rows.filter((r) => g.is(r.order));
          if (!list.length) return null;
          return (
            <section key={g.key} className="card p-6 sm:p-8" data-testid={`group-${g.key}`}>
              <h2 className="text-lg font-bold uppercase">{g.title} <span className="text-ink-faint">({list.length})</span></h2>
              <ul className="mt-3 divide-y divide-line">
                {list.map(({ order, property }) => (
                  <li key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-medium">{property?.title ?? "Имот"}</p>
                      <p className="text-xs text-ink-faint">{fmtDate(order.createdAt)}{order.package ? ` · ${CATALOG[order.package].name}` : ""}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {order.status === "report_ready" && <a href={`/api/orders/${order.id}/pdf`} className="btn-ghost px-3 py-2 text-sm underline">PDF</a>}
                      <Link href={`/orders/${order.id}`} className="btn-secondary px-4 py-2 text-sm">{order.status === "report_ready" ? "Отвори" : order.status === "awaiting_payment" ? "Избери пакет" : "Виж"}</Link>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <section className="card p-6 sm:p-8">
        <h2 className="text-lg font-bold uppercase">Покупки</h2>
        {payments.length === 0 ? <p className="mt-3 text-sm text-ink-soft">Няма плащания.</p> : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm" data-testid="account-payments">
              <thead><tr className="text-xs uppercase tracking-wide text-ink-faint"><th className="py-2 pr-3">Дата</th><th className="pr-3">Имот</th><th className="pr-3">Пакет</th><th className="pr-3">Сума</th><th className="pr-3">Статус</th><th>Начин</th></tr></thead>
              <tbody>
                {payments.map(({ p, title }) => (
                  <tr key={p.id} className="border-t border-line">
                    <td className="py-2 pr-3 whitespace-nowrap">{fmtDate(p.createdAt)}</td><td className="pr-3">{title}</td><td className="pr-3">{p.package ? CATALOG[p.package].name : "—"}</td>
                    <td className="pr-3 whitespace-nowrap">{eurLabel(p.amountCents)}</td><td className="pr-3">{PAY_LABEL[p.status]}</td><td>{PROVIDER_LABEL[p.provider]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card grid gap-6 p-6 sm:p-8 md:grid-cols-2">
        <div>
          <h2 className="text-lg font-bold uppercase">Оферти и съгласия</h2>
          <p className="mb-3 mt-2 text-sm text-ink-soft">Служебните съобщения за поръчките ти идват винаги. Тук решаваш само за оферти, по канал. <Link href="/privacy" className="text-brand underline">Как обработваме данните и какво отива в CRM</Link>.</p>
          <ConsentSettings email={consent.email.granted} sms={consent.sms.granted} phone={account.phone ?? ""} />
        </div>
        <div>
          <h2 className="text-lg font-bold uppercase">Моите данни</h2>
          <p className="mb-3 mt-2 text-sm text-ink-soft">Можеш да изтеглиш всичко, което пазим за теб, или да поискаш изтриване.</p>
          <div className="flex flex-wrap gap-3">
            <a href="/api/account/export" className="btn-secondary">Изтегли данните ми</a>
            <DeleteAccountButton />
          </div>
        </div>
      </section>
    </div>
  );
}
