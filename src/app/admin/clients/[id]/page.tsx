import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isAdmin } from "@/lib/admin";
import { getStore } from "@/lib/store";
import { CATALOG } from "@/lib/catalog";
import { currentConsent } from "@/lib/consent";
import { financeByOrder, incompleteNote } from "@/lib/adminStats";
import type { PackageId } from "@/lib/types";

export const metadata = { title: "Клиент — Администрация" };

const eur = (cents: number) => `${(cents / 100).toLocaleString("bg-BG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const utc = (iso: string) => iso.slice(0, 16).replace("T", " ");
const EVENT: Record<string, string> = { user_registered: "Регистрация", draft_created: "Чернова", data_confirmed: "Потвърдени данни", package_selected: "Избран пакет", checkout_started: "Започнат checkout", paid: "Платено", report_ready: "Готов доклад", report_opened: "Отворен доклад" };
const CH: Record<string, string> = { email: "имейл", sms: "SMS" };
const pkgName = (p?: string | null) => (p && p in CATALOG ? CATALOG[p as PackageId].name : "—");

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) redirect("/admin");
  const { id } = await params;
  const store = await getStore();
  const account = await store.getAccount(id);
  if (!account) notFound();
  const [orders, activityRows, consents, outbox, tasks, contact, consent] = await Promise.all([
    store.listOrdersByOwner(id), store.listRows("activity_events", { ownerId: id }), store.listRows("consent_events", { ownerId: id }),
    store.listRows("crm_outbox", { ownerId: id }), store.listRows("service_tasks", { ownerId: id }), store.getRowByUniq("crm_contacts", `user:${id}`), currentConsent(id),
  ]);
  const perOrder = await Promise.all(orders.map(async (o) => ({
    o, payments: await store.listPayments(o.id), report: await store.getReportByOrder(o.id),
    costs: await store.listRows("cost_entries", { orderId: o.id }), review: await store.getRowByUniq("expert_reviews", `review:${o.id}`),
  })));
  const fin = financeByOrder(orders, perOrder.flatMap((x) => x.payments), perOrder.flatMap((x) => x.costs), perOrder.map((x) => x.review).filter((r): r is NonNullable<typeof r> => !!r));

  type Item = { at: string; what: string; detail: string };
  const timeline: Item[] = [
    ...activityRows.map((r) => ({ at: r.createdAt, what: EVENT[r.status ?? ""] ?? r.status ?? "?", detail: [r.orderId, pkgName((r.data as { package?: string }).package) !== "—" ? pkgName((r.data as { package?: string }).package) : null].filter(Boolean).join(" · ") })),
    ...consents.map((r) => { const d = r.data as { granted?: boolean; source?: string; textVersion?: string }; return { at: r.createdAt, what: `Съгласие за оферти по ${CH[r.status ?? ""] ?? r.status}: ${d.granted ? "дадено" : "отказано"}`, detail: `източник ${d.source ?? "?"} · версия на текста ${d.textVersion ?? "?"}` }; }),
    ...perOrder.flatMap((x) => x.payments.map((p) => ({ at: p.paidAt ?? p.createdAt, what: `Плащане: ${p.status}`, detail: `${p.orderId} · ${eur(p.amountCents)} · ${p.provider === "simulated" ? "симулирано" : "Stripe test"}${p.refundedCents ? ` · възстановени ${eur(p.refundedCents)}` : ""}` }))),
    ...outbox.map((r) => { const d = r.data as { event?: string; lastError?: number }; return { at: r.createdAt, what: `CRM събитие ${d.event ?? "?"}: ${r.status}`, detail: [r.orderId, d.lastError ? `код ${d.lastError}` : null].filter(Boolean).join(" · ") }; }),
    ...tasks.map((r) => ({ at: r.createdAt, what: `Задача за обслужване: ${(r.data as { reason?: string }).reason ?? "?"}`, detail: [r.orderId, r.status === "open" ? "отворена" : "затворена"].filter(Boolean).join(" · ") })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const crmErrors = outbox.filter((r) => ["dead", "failed", "conflict"].includes(r.status ?? ""));
  const cd = (contact?.data ?? {}) as { contactId?: string; lastSyncAt?: string; lastEvent?: string; mock?: boolean; reason?: string };

  return (
    <div className="space-y-6">
      <p className="text-sm"><Link href="/admin/clients" className="text-brand-ink underline">← Клиенти</Link></p>
      <div>
        <h1 className="h-serif text-3xl break-all">{account.email}</h1>
        <p className="mt-1 text-sm text-ink-soft">Регистрация {utc(account.createdAt)} UTC · вход чрез {account.authProvider === "google" ? "Google" : "имейл"} · роля {account.role ?? "client"}{account.termsAcceptedAt ? ` · условия ${account.termsVersion}, приети ${utc(account.termsAcceptedAt)}` : " · условията не са приети"}</p>
        {account.deletedAt && <p className="mt-2 bg-amber-soft p-3 text-sm text-amber">Клиентът е заявил изтриване на {utc(account.deletedAt)} UTC. Виж процедурата за лични данни.</p>}
      </div>

      <section className="grid gap-3 sm:grid-cols-2">
        <div className="card p-5" data-testid="client-consent">
          <h2 className="mb-2 font-medium">Съгласия (текущо състояние)</h2>
          <ul className="space-y-1 text-sm">{(["email", "sms"] as const).map((c) => (
            <li key={c}>Оферти по {CH[c]}: {!consent[c].known ? <b className="text-amber">неизвестно — офертите са блокирани</b> : consent[c].granted ? <b>да</b> : <b>не</b>}{consent[c].at ? ` · ${utc(consent[c].at!)} · ${consent[c].source}` : ""}</li>
          ))}</ul>
          <p className="mt-2 text-xs text-ink-faint">Пълната история е в хронологията по-долу.</p>
        </div>
        <div className="card p-5" data-testid="client-crm">
          <h2 className="mb-2 font-medium">GoHighLevel</h2>
          {!contact ? <p className="text-sm text-ink-faint">Няма свързан контакт.</p> : (
            <ul className="space-y-1 text-sm">
              <li>Състояние: {contact.status === "conflict" ? <b className="text-amber">конфликт ({cd.reason ?? "?"}) — без автоматично сливане</b> : <b>свързан</b>}{cd.mock ? " · mock (локален)" : ""}</li>
              <li>Контакт: <span className="font-mono">{cd.contactId ?? "—"}</span></li>
              <li>Последна синхронизация: {cd.lastSyncAt ? `${utc(cd.lastSyncAt)} UTC · ${cd.lastEvent ?? ""}` : "—"}</li>
            </ul>
          )}
          {crmErrors.length > 0 && <p className="mt-2 text-sm text-amber">{crmErrors.length} събития с грешка — виж опашката в Администрация.</p>}
        </div>
      </section>

      <section className="card p-5" data-testid="client-orders">
        <h2 className="mb-3 font-medium">Поръчки ({orders.length})</h2>
        {perOrder.length === 0 ? <p className="text-sm text-ink-faint">Няма.</p> : (
          <ul className="space-y-3 text-sm">{perOrder.map(({ o, payments, report, review }) => {
            const f = fin.find((x) => x.orderId === o.id);
            return (
              <li key={o.id} className="border border-line p-3">
                <p><span className="font-mono">{o.id}</span> · {pkgName(o.package)}{o.priceCents ? ` · ${eur(o.priceCents)} (ценова версия ${o.priceVersion ?? "?"})` : ""} · статус <b>{o.status}</b> · плащане {o.paymentState ?? "none"}{o.test ? " · тестова" : ""}</p>
                <p className="text-ink-soft">Създадена {utc(o.createdAt)} UTC · версия на входа {o.inputVersion ?? 1} · опити за анализ {o.analysisAttempts}{o.lastErrorCode ? ` · последна грешка ${o.lastErrorCode}` : ""}</p>
                <p className="text-ink-soft">Плащания: {payments.length ? payments.map((p) => `${p.status} ${eur(p.amountCents)}`).join(", ") : "няма"} · Доклад: {report ? `версия ${report.version ?? 1}, ${report.generator === "claude" ? "AI" : "по правила"}` : "няма"}{review ? ` · преглед от архитект: ${review.status}` : ""}</p>
                {f && <p className="mt-1">Остатък след преки разходи: <b className="tabular-nums">{eur(f.residualCents)}</b>{f.unknown.length > 0 && <span className="text-amber"> — {incompleteNote(f.unknown)}</span>}</p>}
                <form method="post" action="/api/admin/action" className="mt-2 flex flex-wrap gap-2">
                  <input type="hidden" name="action" value="add_cost" /><input type="hidden" name="orderId" value={o.id} /><input type="hidden" name="back" value={`/admin/clients/${id}`} />
                  <select name="kind" className="field max-w-[11rem]" aria-label="Вид разход" defaultValue="service"><option value="service">услуга</option><option value="expert">експертен труд</option><option value="payment_fee">платежна такса</option></select>
                  <input name="eur" inputMode="decimal" required className="field w-28" placeholder="€" aria-label="Сума в евро" />
                  <input name="note" maxLength={200} className="field max-w-xs" placeholder="Бележка" aria-label="Бележка" />
                  <button className="btn-secondary">Добави разход</button>
                </form>
              </li>
            );
          })}</ul>
        )}
      </section>

      <section className="card p-5" data-testid="client-timeline">
        <h2 className="mb-3 font-medium">Хронология (UTC)</h2>
        {timeline.length === 0 ? <p className="text-sm text-ink-faint">Няма събития.</p> : (
          <ol className="divide-y divide-line text-sm">{timeline.map((t, i) => (
            <li key={i} className="grid gap-x-4 py-2 sm:grid-cols-[150px_1fr]"><span className="whitespace-nowrap text-ink-faint tabular-nums">{utc(t.at)}</span><span>{t.what}{t.detail && <span className="block text-xs text-ink-faint">{t.detail}</span>}</span></li>
          ))}</ol>
        )}
      </section>
    </div>
  );
}
