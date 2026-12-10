import Link from "next/link";
import { notFound } from "next/navigation";
import { getOwnedOrder } from "@/lib/access";
import { currentOwnerId } from "@/lib/session";
import { getStore } from "@/lib/store";
import { config, formatEur, PRICES } from "@/lib/config";
import { ReportView } from "@/components/ReportView";
import { ArchitectOffer, MaterialsForm, PayButton, RetryButton, StatusPoller } from "@/components/OrderActions";
import { DemoBadge, Section } from "@/components/ui";

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const order = await getOwnedOrder(id, await currentOwnerId());
  if (!order) notFound(); // includes other people's orders: no hint they exist
  const store = await getStore();
  const [property, files, report, arch, payments] = await Promise.all([
    store.getProperty(order.propertyId), store.listFiles(order.id), store.getReportByOrder(order.id),
    store.getArchitectRequest(order.id), store.listPayments(order.id),
  ]);
  const archPaid = payments.some((p) => p.kind === "architect" && p.status === "paid");
  const simulated = !process.env.STRIPE_SECRET_KEY;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href={`/property/${order.propertyId}`} className="text-sm text-ink-soft hover:text-ink">← {property?.title ?? "Имот"}</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h-serif text-3xl">Проверка преди капаро</h1>
        {property?.demo && <DemoBadge />}
      </div>
      {sp.cancelled && <p className="card p-3 text-sm text-ink-soft">Плащането е отказано. Нищо не е таксувано.</p>}

      {order.status === "draft" && (
        <Section title="Материалът още не е достатъчен">
          <p className="mb-4 text-sm text-ink-soft">Не искаме да платиш за доклад, който няма да ти помогне. Липсва:</p>
          <ul className="mb-5 space-y-2" data-testid="missing">
            {order.readiness.missing.map((m) => (
              <li key={m.code} className="rounded-none bg-amber-soft p-3 text-sm text-amber">{m.ask}</li>
            ))}
          </ul>
          <MaterialsForm orderId={order.id} missing={order.readiness.missing.map((m) => m.code)} />
        </Section>
      )}

      {order.status === "awaiting_payment" && (
        <Section title="Материалът е достатъчен">
          <ul className="mb-4 space-y-1 text-sm text-ink-soft">
            <li>✓ Изисквания: {[...order.needs.mustHave, ...order.needs.niceToHave].join(", ") || order.needs.notes.slice(0, 80)}</li>
            <li>✓ План/схема: {files.some((f) => f.kind === "plan") ? `${files.filter((f) => f.kind === "plan").length} качен(и)` : "от обявата"}</li>
            <li>✓ Файлове: {files.length} (частни, видими само за теб)</li>
          </ul>
          {order.readiness.limitations.length > 0 && (
            <div className="mb-4 rounded-none bg-paper p-3 text-sm">
              <p className="font-medium">Какво докладът няма да покрие</p>
              <ul className="mt-1 list-disc pl-5 text-ink-soft">{order.readiness.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
            </div>
          )}
          <PayButton orderId={order.id} label={`Плати ${formatEur(PRICES.reportCents)} и получи доклада`} />
          <p className="mt-2 text-center text-xs text-ink-faint">
            Еднократно плащане за този имот · без абонамент · {simulated ? "в демо режим плащането е симулирано" : "Stripe в тестов режим"}
          </p>
        </Section>
      )}

      {(order.status === "paid" || order.status === "processing") && (
        <Section title="Плащането е получено">
          <StatusPoller orderId={order.id} status={order.status} />
          <p className="text-sm text-ink-soft" role="status">Изготвяме доклада… Страницата ще се обнови сама.</p>
        </Section>
      )}

      {order.status === "analysis_failed" && (
        <Section title="Анализът срещна временна грешка">
          <p className="mb-4 text-sm text-ink-soft">Плащането ти е запазено. Можеш да пуснеш обработката отново — без ново плащане.</p>
          <RetryButton orderId={order.id} />
        </Section>
      )}

      {order.status === "report_ready" && report && (
        <>
          <ReportView report={report} />
          <Section title="Преглед от архитект">
            {archPaid ? (
              <p className="rounded-none bg-brand-soft p-3 text-sm text-brand-ink" data-testid="architect-queued">
                Заявката е приета: „{arch?.question}“. Архитект ще прегледа плана и доклада (пилотен срок до 3 работни дни). Статусът: {arch?.status === "queued" ? "в опашка" : arch?.status}.
              </p>
            ) : (
              <ArchitectOffer orderId={order.id} initialQuestion={arch?.question ?? ""} />
            )}
          </Section>
          <Section title="Проверка от адвокат и оглед">
            <p className="text-sm text-ink-soft">
              Собствеността и тежестите се проверяват от адвокат в отделен защитен процес. Огледът на място също е отделна заявка. Цена и срок — след уточняване.
            </p>
            <Link href={`/property/${order.propertyId}`} className="btn-secondary mt-3">Заяви от страницата на имота</Link>
          </Section>
        </>
      )}
      {!config.stripe && <p className="text-center text-xs text-ink-faint">Демо: плащанията в тази инсталация са симулирани.</p>}
    </div>
  );
}
