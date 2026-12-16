import Link from "next/link";
import { getStore } from "@/lib/store";
import { checkConfig } from "@/lib/configCheck";
import { CATALOG, PACKAGE_IDS } from "@/lib/catalog";
import { fmtDate } from "@/components/ui";
import { dropoff, financeByOrder, financeByPackage, funnel, incompleteNote, parseFilter, type DataKind } from "@/lib/adminStats";

const eur = (cents: number) => `${(cents / 100).toLocaleString("bg-BG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const pct = (x: number | null) => (x === null ? "—" : `${(x * 100).toLocaleString("bg-BG", { maximumFractionDigits: 1 })}%`);
const KIND_LABEL: Record<DataKind, string> = { real: "Реални данни", test: "Тестови данни (симулация и Stripe test mode)" };
const STATUSES = ["draft", "awaiting_payment", "paid", "processing", "expert_review", "report_ready", "analysis_failed", "needs_attention", "refunded"];
const th = "py-1.5 pr-3 text-left text-xs font-semibold uppercase tracking-wide text-ink-faint";
const td = "py-1.5 pr-3 align-top";

function Hidden({ action, id, back }: { action: string; id?: string; back: string }) {
  return (<><input type="hidden" name="action" value={action} />{id && <input type="hidden" name="id" value={id} />}<input type="hidden" name="back" value={back} /></>);
}

/** Funnel, drop-off, finance, queues, configuration, roles and the audit trail. Server-rendered from the store. */
export async function Ops({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const f = parseFilter(sp);
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : (sp[k] as string | undefined)) ?? "";
  const store = await getStore();
  const [orders, payments, accounts, events, costs, jobs, outbox, contacts, reviews, tasks, auditRows] = await Promise.all([
    store.listAllOrders(), store.listAllPayments(), store.listAccounts(), store.listRows("activity_events", { limit: 20000 }), store.listRows("cost_entries", { limit: 20000 }),
    store.listRows("jobs", { limit: 2000 }), store.listRows("crm_outbox", { limit: 2000 }), store.listRows("crm_contacts", { limit: 2000 }),
    store.listRows("expert_reviews", { limit: 500 }), store.listRows("service_tasks", { status: "open", limit: 500 }), store.listRows("audit_log", { limit: 30 }),
  ]);
  // Live Stripe keys are refused by the app, so no real money can exist yet: everything is test data.
  const allTest = !(process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_live_");
  const want = one("data");
  const kinds: DataKind[] = want === "real" ? ["real"] : want === "test" ? ["test"] : ["real", "test"];
  const fin = financeByOrder(orders, payments, costs, reviews, f, allTest);
  const emailOf = new Map(accounts.map((a) => [a.id, a.email]));
  const sources = [...new Set([...orders.map((o) => o.source), ...events.map((e) => (e.data as { source?: string | null }).source)].filter((x): x is string => !!x))].sort();
  const back = "/admin";

  const badJobs = jobs.filter((j) => j.status === "dead" || (j.status === "queued" && ((j.data as { attempts?: number }).attempts ?? 0) > 0));
  const badCrm = outbox.filter((o) => ["dead", "failed", "conflict", "disabled"].includes(o.status ?? ""));
  const openReviews = reviews.filter((r) => r.status !== "approved");
  const conflicts = contacts.filter((c) => c.status === "conflict");
  const cfg = checkConfig();
  const staff = accounts.filter((a) => a.role === "expert" || a.role === "admin");

  return (
    <>
      <form method="get" className="card grid gap-3 p-5 sm:grid-cols-3 lg:grid-cols-7" data-testid="admin-filters">
        <div><label className="label" htmlFor="f-from">От дата</label><input id="f-from" name="from" type="date" className="field" defaultValue={one("from")} /></div>
        <div><label className="label" htmlFor="f-to">До дата</label><input id="f-to" name="to" type="date" className="field" defaultValue={one("to")} /></div>
        <div><label className="label" htmlFor="f-pkg">Пакет</label>
          <select id="f-pkg" name="pkg" className="field" defaultValue={one("pkg")}><option value="">всички</option>{PACKAGE_IDS.map((p) => <option key={p} value={p}>{CATALOG[p].name}</option>)}</select></div>
        <div><label className="label" htmlFor="f-source">Източник</label>
          <select id="f-source" name="source" className="field" defaultValue={one("source")}><option value="">всички</option>{sources.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label className="label" htmlFor="f-status">Статус на поръчка</label>
          <select id="f-status" name="status" className="field" defaultValue={one("status")}><option value="">всички</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label className="label" htmlFor="f-data">Данни</label>
          <select id="f-data" name="data" className="field" defaultValue={want}><option value="">реални и тестови, отделно</option><option value="real">само реални</option><option value="test">само тестови</option></select></div>
        <div><label className="label" htmlFor="f-hours">Отпадане след (часа)</label><input id="f-hours" name="hours" type="number" min={1} max={720} className="field" defaultValue={f.hours} /></div>
        <div className="flex gap-3 sm:col-span-3 lg:col-span-7"><button className="btn-primary">Приложи</button><Link href="/admin" className="btn-secondary">Изчисти</Link><Link href="/admin/clients" className="btn-secondary">Клиенти</Link></div>
        <p className="text-xs text-ink-faint sm:col-span-3 lg:col-span-7">Времената са в UTC. Тестовите данни никога не се събират с реалните.{allTest ? " В момента приложението не приема реални плащания, затова всичко е тестово." : ""}</p>
      </form>

      <section className="card p-5" data-testid="admin-funnel">
        <h2 className="mb-1 font-medium">Фуния</h2>
        <p className="mb-3 text-sm text-ink-soft">Уникални потребители и поръчки се броят отделно. Конверсията е спрямо предишната стъпка; знаменателят е написан за всеки ред. Анонимните посещения не са тук — за тях виж „Основни стъпки“ по-долу.</p>
        {kinds.map((k) => (
          <div key={k} className="mb-5 last:mb-0">
            <h3 className="mb-2 text-sm font-semibold text-brand">{KIND_LABEL[k]}</h3>
            <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-sm">
              <thead><tr><th className={th}>Стъпка</th><th className={th}>Потребители</th><th className={th}>Поръчки</th><th className={th}>Конв. потребители</th><th className={th}>Конв. поръчки</th><th className={th}>Знаменател</th></tr></thead>
              <tbody>{funnel(events, orders, f, k, allTest).map((r) => (
                <tr key={r.id} className="border-t border-line"><td className={td}>{r.label}</td><td className={`${td} tabular-nums`}>{r.users}</td><td className={`${td} tabular-nums`}>{r.orders ?? "—"}</td>
                  <td className={`${td} tabular-nums`}>{pct(r.convUsers)}</td><td className={`${td} tabular-nums`}>{pct(r.convOrders)}</td><td className={`${td} text-xs text-ink-faint`}>{r.denominator}</td></tr>
              ))}</tbody>
            </table></div>
          </div>
        ))}
      </section>

      <section className="card p-5" data-testid="admin-dropoff">
        <h2 className="mb-1 font-medium">Отпадане след {f.hours} ч</h2>
        <p className="mb-3 text-sm text-ink-soft">Стигнали до стъпката и недостигнали следващата в рамките на {f.hours} часа. „Преценени“ са само тези, чийто срок вече е изтекъл; останалите още са в срок.</p>
        {kinds.map((k) => (
          <div key={k} className="mb-5 last:mb-0">
            <h3 className="mb-2 text-sm font-semibold text-brand">{KIND_LABEL[k]}</h3>
            <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
              <thead><tr><th className={th}>От → към</th><th className={th}>Мерна единица</th><th className={th}>Стигнали</th><th className={th}>Преценени</th><th className={th}>Отпаднали</th><th className={th}>Дял (отпаднали ÷ преценени)</th></tr></thead>
              <tbody>{dropoff(events, orders, f, k, f.hours, new Date(), allTest).map((r) => (
                <tr key={r.from} className="border-t border-line"><td className={td}>{r.from} → {r.to}</td><td className={td}>{r.unit}</td><td className={`${td} tabular-nums`}>{r.reached}</td><td className={`${td} tabular-nums`}>{r.eligible}</td><td className={`${td} tabular-nums`}>{r.dropped}</td><td className={`${td} tabular-nums`}>{pct(r.eligible ? r.dropped / r.eligible : null)}</td></tr>
              ))}</tbody>
            </table></div>
          </div>
        ))}
      </section>

      <section className="card p-5" data-testid="admin-finance">
        <h2 className="mb-1 font-medium">Финанси по пакет</h2>
        <p className="mb-3 text-sm text-ink-soft">Остатък след преки разходи = постъпления − възстановявания − известните преки разходи. Това не е чиста печалба: не включва данъци, хостинг, реклама и общи разходи. Когато разход липсва, редът е означен като непълен.</p>
        {kinds.map((k) => {
          const rows = financeByPackage(fin, k);
          return (
            <div key={k} className="mb-5 last:mb-0">
              <h3 className="mb-2 text-sm font-semibold text-brand">{KIND_LABEL[k]}</h3>
              {rows.length === 0 ? <p className="text-sm text-ink-faint">Няма платени поръчки за избрания период.</p> : (
                <div className="overflow-x-auto"><table className="w-full min-w-[980px] text-sm">
                  <thead><tr>{["Пакет", "Поръчки", "Постъпления", "Възстановени", "Платежни такси", "AI", "AI токени (вход / изход)", "Услуги", "Експертен труд", "Остатък след преки разходи"].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
                  <tbody>{rows.map((r) => (
                    <tr key={r.pkg} className="border-t border-line">
                      <td className={td}>{CATALOG[r.pkg as keyof typeof CATALOG]?.name ?? r.pkg}</td><td className={`${td} tabular-nums`}>{r.orders}</td><td className={`${td} tabular-nums`}>{eur(r.revenueCents)}</td><td className={`${td} tabular-nums`}>{eur(r.refundCents)}</td>
                      <td className={`${td} tabular-nums`}>{eur(r.feeCents)}</td><td className={`${td} tabular-nums`}>{eur(r.aiCents)}</td><td className={`${td} tabular-nums`}>{r.inputTokens.toLocaleString("bg-BG")} / {r.outputTokens.toLocaleString("bg-BG")}</td>
                      <td className={`${td} tabular-nums`}>{eur(r.serviceCents)}</td><td className={`${td} tabular-nums`}>{eur(r.expertCents)}</td>
                      <td className={td}><span className="tabular-nums">{eur(r.residualCents)}</span>{r.unknown.length > 0 && <span className="block text-xs text-amber">{incompleteNote(r.unknown)} ({r.incompleteOrders} от {r.orders} поръчки)</span>}</td>
                    </tr>
                  ))}</tbody>
                </table></div>
              )}
              {rows.length > 0 && (
                <details className="mt-3 text-sm"><summary className="cursor-pointer text-ink-soft">По поръчка ({fin.filter((x) => x.kind === k).length})</summary>
                  <div className="overflow-x-auto"><table className="mt-2 w-full min-w-[760px] text-xs">
                    <thead><tr>{["Поръчка", "Клиент", "Пакет", "Постъпления", "Възстановени", "Известни разходи", "Остатък след преки разходи"].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
                    <tbody>{fin.filter((x) => x.kind === k).map((r) => (
                      <tr key={r.orderId} className="border-t border-line"><td className={`${td} font-mono`}>{r.orderId}</td>
                        <td className={td}><Link className="text-brand-ink underline" href={`/admin/clients/${r.ownerId}`}>{emailOf.get(r.ownerId) ?? "без профил"}</Link></td><td className={td}>{r.pkg}</td>
                        <td className={`${td} tabular-nums`}>{eur(r.revenueCents)}</td><td className={`${td} tabular-nums`}>{eur(r.refundCents)}</td><td className={`${td} tabular-nums`}>{eur(r.feeCents + r.aiCents + r.serviceCents + r.expertCents)}</td>
                        <td className={td}><span className="tabular-nums">{eur(r.residualCents)}</span>{r.unknown.length > 0 && <span className="block text-amber">{incompleteNote(r.unknown)}</span>}</td></tr>
                    ))}</tbody>
                  </table></div>
                </details>
              )}
            </div>
          );
        })}
      </section>

      <section className="card space-y-5 p-5" data-testid="admin-queues">
        <h2 className="font-medium">Опашки</h2>
        <div>
          <h3 className="mb-2 text-sm font-semibold">Експертни прегледи ({openReviews.length} отворени)</h3>
          {openReviews.length === 0 ? <p className="text-sm text-ink-faint">Няма.</p> : (
            <ul className="space-y-2 text-sm">{openReviews.map((r) => {
              const expertId = (r.data as { expertId?: string | null }).expertId;
              return (
                <li key={r.id} className="border border-line p-3">
                  <p><span className="font-mono">{r.orderId}</span> · {r.status === "assigned" ? "възложен" : "в преглед"} · {expertId ? emailOf.get(expertId) ?? "експерт без профил" : <span className="text-amber">няма експерт</span>} · {fmtDate(r.createdAt)}</p>
                  <form method="post" action="/api/admin/action" className="mt-2 flex flex-wrap gap-2"><Hidden action="assign_review" id={r.id} back={back} />
                    <input name="email" type="email" required className="field max-w-xs" placeholder="Имейл на експерт" aria-label="Имейл на експерт" /><button className="btn-secondary">Възложи</button></form>
                </li>
              );
            })}</ul>
          )}
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold">Неуспешни задачи ({badJobs.length})</h3>
          {badJobs.length === 0 ? <p className="text-sm text-ink-faint">Няма.</p> : (
            <ul className="space-y-2 text-sm">{badJobs.map((j) => {
              const d = j.data as { kind?: string; attempts?: number };
              return (
                <li key={j.id} className="flex flex-wrap items-center justify-between gap-2 border border-line p-3">
                  <span>{d.kind ?? "?"} · {j.status === "dead" ? <b className="text-amber">спряна</b> : "чака нов опит"} · опити {d.attempts ?? 0}{j.orderId ? <> · <span className="font-mono">{j.orderId}</span></> : null} · {fmtDate(j.updatedAt ?? j.createdAt)}</span>
                  <form method="post" action="/api/admin/action"><Hidden action="retry_job" id={j.id} back={back} /><button className="btn-secondary">Пусни отново</button></form>
                </li>
              );
            })}</ul>
          )}
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold">CRM (GoHighLevel) — за преглед ({badCrm.length}){conflicts.length > 0 && <span className="text-amber"> · {conflicts.length} конфликта на контакти</span>}</h3>
          {badCrm.length === 0 ? <p className="text-sm text-ink-faint">Няма.</p> : (
            <ul className="space-y-2 text-sm">{badCrm.map((o) => {
              const d = o.data as { event?: string; attempts?: number; lastError?: number };
              const label = { dead: "спряно след повторения", failed: "отказано от CRM", conflict: "конфликт между контакти — без автоматично сливане", disabled: "CRM не е настроен" }[o.status ?? ""] ?? o.status;
              return (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 border border-line p-3">
                  <span>{d.event ?? "?"} · <b className="text-amber">{label}</b>{d.lastError ? ` · код ${d.lastError}` : ""} · опити {d.attempts ?? 0} · {o.ownerId ? <Link className="text-brand-ink underline" href={`/admin/clients/${o.ownerId}`}>{emailOf.get(o.ownerId) ?? "клиент"}</Link> : "—"}</span>
                  {o.status !== "conflict" && <form method="post" action="/api/admin/action"><Hidden action="retry_crm" id={o.id} back={back} /><button className="btn-secondary">Опитай пак</button></form>}
                </li>
              );
            })}</ul>
          )}
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold">Задачи за обслужване ({tasks.length} отворени)</h3>
          {tasks.length === 0 ? <p className="text-sm text-ink-faint">Няма.</p> : (
            <ul className="space-y-2 text-sm">{tasks.map((t) => (
              <li key={t.id} className="border border-line p-3">
                <p>{(t.data as { reason?: string }).reason ?? "?"}{t.orderId ? <> · <span className="font-mono">{t.orderId}</span></> : null} · {t.ownerId ? <Link className="text-brand-ink underline" href={`/admin/clients/${t.ownerId}`}>{emailOf.get(t.ownerId) ?? "клиент"}</Link> : "—"} · {fmtDate(t.createdAt)}</p>
                <form method="post" action="/api/admin/action" className="mt-2 flex flex-wrap gap-2"><Hidden action="close_task" id={t.id} back={back} />
                  <input name="note" className="field max-w-sm" maxLength={300} placeholder="Какво е направено" aria-label="Бележка" /><button className="btn-secondary">Затвори</button></form>
              </li>
            ))}</ul>
          )}
        </div>
      </section>

      <section className="card p-5" data-testid="admin-config">
        <h2 className="mb-1 font-medium">Конфигурация</h2>
        <p className="mb-3 text-sm text-ink-soft">Само имена и състояние. Стойностите никога не се показват.</p>
        <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">{cfg.map((i) => (
          <li key={i.key} className="flex gap-2"><span className={i.ok ? "text-brand" : i.level === "critical" ? "text-amber" : "text-ink-faint"}>{i.ok ? "✓" : "✗"}</span>
            <span><span className="font-mono text-xs">{i.key}</span> <span className="text-xs text-ink-faint">({i.level === "critical" ? "критично" : i.level === "recommended" ? "препоръчано" : "по избор"})</span></span></li>
        ))}</ul>
      </section>

      <section className="card p-5" data-testid="admin-roles">
        <h2 className="mb-1 font-medium">Роли</h2>
        <p className="mb-3 text-sm text-ink-soft">Експертът вижда само възложените му случаи. Всяка промяна се записва в журнала.</p>
        <form method="post" action="/api/admin/action" className="flex flex-wrap gap-2"><Hidden action="set_role" back={back} />
          <input name="email" type="email" required className="field max-w-xs" placeholder="Имейл на профил" aria-label="Имейл" />
          <select name="role" className="field max-w-[12rem]" defaultValue="expert" aria-label="Роля"><option value="client">клиент</option><option value="expert">експерт</option><option value="admin">администратор</option></select>
          <button className="btn-secondary">Запази ролята</button></form>
        {staff.length > 0 && <ul className="mt-3 space-y-1 text-sm">{staff.map((a) => <li key={a.id}>{a.email} — {a.role === "admin" ? "администратор" : "експерт"}</li>)}</ul>}
      </section>

      <section className="card p-5" data-testid="admin-audit">
        <h2 className="mb-3 font-medium">Журнал на промените (последните 30)</h2>
        {auditRows.length === 0 ? <p className="text-sm text-ink-faint">Няма записи.</p> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-xs">
            <thead><tr><th className={th}>Час (UTC)</th><th className={th}>Кой</th><th className={th}>Действие</th><th className={th}>Обект</th></tr></thead>
            <tbody>{auditRows.map((r) => { const d = r.data as { actor?: string; target?: string }; return (
              <tr key={r.id} className="border-t border-line"><td className={`${td} whitespace-nowrap`}>{r.createdAt.slice(0, 16).replace("T", " ")}</td><td className={td}>{d.actor ?? "—"}</td><td className={td}>{r.status}</td><td className={`${td} font-mono`}>{d.target ?? "—"}</td></tr>
            ); })}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
