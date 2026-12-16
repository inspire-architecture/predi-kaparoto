import Link from "next/link";
import { notFound } from "next/navigation";
import { getOwnedOrder } from "@/lib/access";
import { currentOwnerId } from "@/lib/session";
import { getStore } from "@/lib/store";
import { config } from "@/lib/config";
import { paymentGateway } from "@/lib/payments";
import { salesBlockers } from "@/lib/configCheck";
import { CATALOG, PACKAGE_IDS, eurLabel } from "@/lib/catalog";
import { activity } from "@/lib/ops";
import { ReportView } from "@/components/ReportView";
import { MaterialsForm, PackagePicker, RetryButton, StatusPoller, type PackageOption } from "@/components/OrderActions";
import { DemoBadge, Section } from "@/components/ui";

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const order = await getOwnedOrder(id, await currentOwnerId());
  if (!order) notFound(); // includes other people's orders: no hint they exist
  const store = await getStore();
  const [property, files] = await Promise.all([store.getProperty(order.propertyId), store.listFiles(order.id)]);
  // The report is read only once the server says the order is ready (Premium: after the architect approved).
  const report = order.status === "report_ready" ? await store.getReportByOrder(order.id) : null;
  if (report && !order.openedAt) {
    await store.updateOrder({ ...order, openedAt: new Date().toISOString() });
    await activity("report_opened", { ownerId: order.ownerId, orderId: order.id, pkg: order.package, test: order.test });
  }
  const gw = paymentGateway();
  const salesOpen = !!gw && (gw.name === "simulated" || salesBlockers().length === 0);
  const mode = gw?.name === "stripe_test" ? "Stripe в тестов режим — не се таксува реална карта" : "тестов режим: плащането е симулирано";
  const options: PackageOption[] = PACKAGE_IDS.map((pid) => {
    const d = CATALOG[pid];
    const premiumOff = pid === "premium" && !config.premium.available;
    return {
      id: pid, name: d.name, price: eurLabel(d.priceCents), summary: d.summary, includes: d.includes, available: !premiumOff,
      note: pid === "premium" ? (premiumOff ? "В момента няма свободен архитект — не се продава." : `Срок за становището: до ${config.premium.slaDays} работни дни.`) : undefined,
    };
  });
  const waitingProvider = order.status === "awaiting_payment" && order.paymentState === "pending" && sp.back;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link href="/account" className="text-sm text-ink-soft hover:text-ink">← Моите анализи</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h-serif text-3xl">{property?.title ?? "Анализ на имот"}</h1>
        {property?.demo && <DemoBadge />}
      </div>
      <p className="text-sm text-ink-soft" data-testid="order-status">Статус: <b>{STATUS[order.status]}</b>{order.package ? ` · пакет ${CATALOG[order.package].name}` : ""}</p>
      {sp.cancelled && <p className="card p-3 text-sm text-ink-soft" role="status">Плащането е отказано. Нищо не е таксувано, а черновата ти е запазена.</p>}
      {order.paymentState === "failed" && order.status === "awaiting_payment" && <p className="bg-amber-soft p-3 text-sm text-amber">Плащането не мина. Нищо не е таксувано. Можеш да опиташ отново.</p>}
      {order.paymentState === "expired" && order.status === "awaiting_payment" && <p className="card p-3 text-sm text-ink-soft">Сесията за плащане изтече. Черновата е запазена.</p>}

      {order.status === "draft" && (
        <Section title="Данните още не стигат">
          <p className="mb-4 text-sm text-ink-soft">Не искаме да платиш за доклад, който няма да ти помогне. Липсва:</p>
          <ul className="mb-5 space-y-2" data-testid="missing">
            {order.readiness.missing.map((m) => (
              <li key={m.code} className="rounded-none bg-amber-soft p-3 text-sm text-amber">{m.ask}</li>
            ))}
          </ul>
          <MaterialsForm orderId={order.id} missing={order.readiness.missing.map((m) => m.code)} />
        </Section>
      )}

      {order.status === "awaiting_payment" && waitingProvider && (
        <Section title="Чакаме потвърждение за плащането">
          <StatusPoller orderId={order.id} status={order.status} />
          <p className="text-sm text-ink-soft" role="status">Плащането се потвърждава от платежния доставчик към нашия сървър. Тази страница само показва статуса и ще се обнови сама. Ако си отказал(а) плащането, избери пакет отново по-долу.</p>
        </Section>
      )}

      {order.status === "awaiting_payment" && (
        <Section title="Данните са подготвени">
          <p className="mb-3 text-sm text-ink-soft">Още нищо не е анализирано. Анализът започва след плащане и се прави само върху данните по-долу.</p>
          <ul className="mb-4 space-y-1 text-sm text-ink-soft" data-testid="prepared">
            <li>✓ Изисквания: {[...order.needs.mustHave, ...order.needs.niceToHave].join(", ") || order.needs.notes.slice(0, 80) || "няма посочени"}</li>
            <li>✓ План/схема: {files.some((f) => f.kind === "plan") ? `${files.filter((f) => f.kind === "plan").length} качен(и)` : "от обявата"}</li>
            <li>✓ Файлове: {files.length} (частни, видими само за теб)</li>
            <li>✓ Цел: {PURPOSE[order.context?.purpose ?? "unknown"]} · бюджет: {order.context?.totalBudgetEur ? `${order.context.totalBudgetEur.toLocaleString("bg-BG")} €` : "не знам"} · ремонт: {RENO[order.context?.renovation ?? "unknown"]}</li>
          </ul>
          {order.readiness.limitations.length > 0 && (
            <div className="mb-4 rounded-none bg-paper p-3 text-sm">
              <p className="font-medium">Какво докладът няма да покрие</p>
              <ul className="mt-1 list-disc pl-5 text-ink-soft">{order.readiness.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
            </div>
          )}
          {salesOpen ? <PackagePicker orderId={order.id} options={options} mode={mode} /> : (
            <p className="bg-amber-soft p-4 text-sm text-amber" data-testid="sales-closed">Плащанията още не са отворени. Черновата ти е запазена в „Моите анализи“ — ще можеш да избереш пакет, щом започнем.</p>
          )}
        </Section>
      )}

      {(order.status === "paid" || order.status === "processing") && (
        <Section title="Плащането е потвърдено">
          <StatusPoller orderId={order.id} status={order.status} />
          <p className="text-sm text-ink-soft" role="status">Анализът е в обработка. Страницата ще се обнови сама; можеш и да я затвориш — ще го намериш в „Моите анализи“.</p>
        </Section>
      )}

      {order.status === "expert_review" && (
        <Section title="При архитект">
          <p className="text-sm text-ink-soft" data-testid="expert-wait">Автоматичната част е готова. Докладът се публикува, след като архитектът го прегледа и одобри писменото си становище (до {config.premium.slaDays} работни дни). Дотогава не показваме непрегледан доклад.</p>
        </Section>
      )}

      {order.status === "analysis_failed" && (
        <Section title="Анализът срещна временна грешка">
          <p className="mb-4 text-sm text-ink-soft">Плащането ти е запазено. Можеш да пуснеш обработката отново — без ново плащане.</p>
          <RetryButton orderId={order.id} />
        </Section>
      )}

      {order.status === "needs_attention" && (
        <Section title="Поемаме случая ръчно">
          <p className="text-sm text-ink-soft" data-testid="needs-attention">Плащането ти е потвърдено, но анализът не завърши автоматично. Създадохме задача за наш човек — няма да плащаш отново. Ще получиш известие, когато докладът е готов.</p>
        </Section>
      )}

      {order.status === "refunded" && (
        <Section title="Сумата е възстановена">
          <p className="text-sm text-ink-soft">Плащането за тази поръчка е върнато и анализ не се изготвя.</p>
        </Section>
      )}

      {report && (
        <>
          <div className="flex flex-wrap gap-3 print:hidden">
            <a href={`/api/orders/${order.id}/pdf`} className="btn-primary" data-testid="pdf-link">Изтегли PDF</a>
            <Link href={`/calculators?${new URLSearchParams({ ...(order.declaredAreaNet ?? property?.areaNet ? { area: String(order.declaredAreaNet ?? property?.areaNet) } : {}) }).toString()}`} className="btn-secondary">Калкулатор на инвестицията</Link>
          </div>
          <ReportView report={report} />
          <Section title="Адвокат и оглед">
            <p className="text-sm text-ink-soft">Собствеността и тежестите се проверяват от адвокат в отделен процес. Виж следващите стъпки в пакетите.</p>
            <Link href="/packages" className="btn-secondary mt-3">Следващи стъпки</Link>
          </Section>
        </>
      )}
      {gw?.name === "simulated" && <p className="text-center text-xs text-ink-faint">Тестова инсталация: плащанията са симулирани.</p>}
    </div>
  );
}

const STATUS: Record<string, string> = {
  draft: "чернова — липсват данни", awaiting_payment: "очаква плащане", paid: "платено", processing: "в обработка", expert_review: "при архитект",
  report_ready: "готов", analysis_failed: "временна грешка", needs_attention: "поет ръчно", refunded: "възстановено плащане",
};
const PURPOSE: Record<string, string> = { home: "за живеене", investment: "инвестиция", other: "друго", unknown: "не знам" };
const RENO: Record<string, string> = { none: "без ремонт", cosmetic: "козметичен", partial: "частичен", complete: "пълен", new_finish: "довършване", unknown: "не знам" };
