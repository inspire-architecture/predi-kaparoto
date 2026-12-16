import { isAdmin } from "@/lib/admin";
import { getStore } from "@/lib/store";
import { modeSummary } from "@/lib/config";
import { ImportForm } from "@/components/ImportForm";
import { fmtDate } from "@/components/ui";
import { REQUEST_LABEL } from "@/lib/packages";
import { Ops } from "./Ops";

export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  if (!(await isAdmin())) {
    return (
      <form method="post" action="/api/admin/login" className="card mx-auto max-w-sm space-y-3 p-5">
        <h1 className="h-serif text-2xl">Администрация</h1>
        <input name="token" type="password" className="field" placeholder="Админ токен" required />
        {sp.error && <p className="text-sm text-amber">Грешен токен</p>}
        <button className="btn-primary w-full">Вход</button>
        <p className="hint">Локално по подразбиране: <code>local-admin</code> (задай ADMIN_TOKEN извън локален режим).</p>
      </form>
    );
  }
  const store = await getStore();
  const [sources, runs, dups, counts, listings, services, submissions] = await Promise.all([
    store.listSources(), store.listImportRuns(10), store.listDuplicates(), store.countAnalytics(), store.listListings(), store.listServiceRequests(),
    store.listSubmissions(),
  ]);
  const pendingSubs = submissions.filter((x) => x.status === "pending_review");
  const mode = modeSummary();
  return (
    <div className="space-y-6">
      <h1 className="h-serif text-3xl">Администрация</h1>
      <p className="text-sm text-ink-soft">Режим: хранилище <b>{mode.store}</b> · плащания <b>{mode.payments}</b> · анализ <b>{mode.analysis}</b></p>

      <Ops sp={sp} />

      <section className="card p-5">
        <h2 className="mb-3 font-medium">Основни стъпки — анонимна аналитика (без лични данни)</h2>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5" data-testid="analytics">
          {([["search", "Търсения"], ["property_saved", "Запазени имоти"], ["check_started", "Започнати проверки"], ["report_paid", "Платени доклади"], ["architect_requested", "Заявки за архитект"]] as const).map(([k, l]) => (
            <div key={k} className="rounded-none bg-paper p-3"><dt className="text-ink-faint">{l}</dt><dd className="text-2xl">{counts[k]}</dd></div>
          ))}
        </dl>
      </section>

      <section id="submissions" className="card p-5" data-testid="admin-submissions">
        <h2 className="mb-1 font-medium">Заявки за листване ({pendingSubs.length} чакат)</h2>
        <p className="mb-3 text-sm text-ink-soft">Провери, че данните са правдоподобни и в описанието няма телефони, лични данни или реклама. Публикуването не дава по-добра позиция.</p>
        {pendingSubs.length === 0 ? <p className="text-sm text-ink-faint">Няма чакащи.</p> : (
          <ul className="space-y-3 text-sm">
            {pendingSubs.map((x) => (
              <li key={x.id} className="border border-line p-3">
                <p><b>{x.title}</b> · {x.district} · {x.priceEur.toLocaleString("bg-BG")} € · {x.role === "agency" ? `агенция ${x.agencyName}` : "собственик"} · {fmtDate(x.createdAt)}</p>
                <p className="text-ink-soft">площ {x.areaNet ?? "—"} / {x.areaGross ?? "—"} м² · спални {x.bedrooms ?? "—"} · етаж {x.floor ?? "—"}/{x.totalFloors ?? "—"} · {x.construction} · {x.condition} · КИ {x.cadastralId ?? "—"}</p>
                <p className="mt-1 whitespace-pre-line text-ink-soft">{x.description}</p>
                <form method="post" action={`/api/admin/submissions/${x.id}`} className="mt-2 flex flex-wrap gap-2">
                  <input name="note" className="field max-w-xs" placeholder="Бележка (задължителна при отказ)" maxLength={300} />
                  <button name="action" value="publish" className="btn-primary">Публикувай</button>
                  <button name="action" value="reject" className="btn-secondary">Откажи</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-5">
        <h2 className="mb-3 font-medium">Импорт от агенция</h2>
        <p className="mb-3 text-sm text-ink-soft">
          Примерни файлове: <a className="text-brand-ink underline" href="/samples/agency-sample.csv">CSV</a> · <a className="text-brand-ink underline" href="/samples/agency-sample.xml">XML</a>.
          Повторният импорт не създава дубликати (ключ: източник + външен ID). Липсващите обяви при пълен импорт стават „свалени“, не „продадени“.
        </p>
        <ImportForm sources={sources.filter((s) => s.kind === "agency_feed" || s.kind === "portal_adapter").map((s) => ({ id: s.id, name: s.name, enabled: s.enabled && s.rights.accessConfirmed }))} />
      </section>

      <section className="card p-5">
        <h2 className="mb-3 font-medium">Последни импорти</h2>
        {runs.length === 0 ? <p className="text-sm text-ink-faint">Няма.</p> : (
          <ul className="space-y-3 text-sm">
            {runs.map((r) => (
              <li key={r.id} className="rounded-none border border-line p-3">
                <p><b>{r.fileName}</b> · {r.sourceId} · {fmtDate(r.at)}</p>
                <p className="text-ink-soft">нови {r.created} · обновени {r.updated} · без промяна {r.unchanged} · свалени {r.removed} · сигурно съвпадение {r.mergedBySecureMatch} · възможни дубликати {r.possibleDuplicates} · грешки {r.errors.length}</p>
                {r.errors.length > 0 && (
                  <details className="mt-2"><summary className="cursor-pointer text-amber">Грешки ({r.errors.length})</summary>
                    <table className="mt-2 w-full text-xs"><tbody>
                      {r.errors.map((e, i) => <tr key={i} className="border-t border-line"><td className="py-1 pr-2">ред {e.row || "—"}</td><td className="pr-2">{e.externalId ?? ""}</td><td className="pr-2 font-mono">{e.field}</td><td>{e.message}</td></tr>)}
                    </tbody></table>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-5">
        <h2 className="mb-3 font-medium">Възможни дубликати (не са обединени)</h2>
        <ul className="space-y-2 text-sm">
          {dups.map((d) => {
            const a = listings.find((l) => l.id === d.listingA), b = listings.find((l) => l.id === d.listingB);
            return <li key={d.id} className="rounded-none bg-paper p-3"><b>{a?.externalId}</b> ↔ <b>{b?.externalId}</b> · {d.status === "open" ? "за преглед" : d.status}<br /><span className="text-ink-soft">{d.reason}</span></li>;
          })}
        </ul>
      </section>

      <section className="card p-5">
        <h2 className="mb-3 font-medium">Източници и права</h2>
        <ul className="space-y-2 text-sm">
          {sources.map((s) => (
            <li key={s.id} className="flex flex-wrap justify-between gap-2 border-b border-line pb-2">
              <span>{s.name} <span className="text-ink-faint">({s.kind})</span></span>
              <span className={s.enabled ? "text-brand-ink" : "text-amber"}>{s.enabled ? "активен" : "изключен"} · достъп {s.rights.accessConfirmed ? "потвърден" : "непотвърден"} · снимки {s.rights.photos ? "да" : "не"}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card p-5 text-sm" data-testid="admin-requests">
        <h2 className="mb-2 font-medium">Заявки по пакети ({services.length} чакат цена и срок)</h2>
        {services.length === 0 ? <p className="text-ink-faint">Няма.</p> : (
          <table className="w-full text-left text-xs">
            <thead><tr className="text-ink-faint"><th className="py-1 pr-2">Дата</th><th className="pr-2">Стъпка</th><th className="pr-2">Имот / площ</th><th className="pr-2">Имейл</th><th>Бележка</th></tr></thead>
            <tbody>
              {[...services].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => (
                <tr key={r.id} className="border-t border-line align-top">
                  <td className="py-1.5 pr-2 whitespace-nowrap">{fmtDate(r.createdAt)}</td>
                  <td className="pr-2">{REQUEST_LABEL[r.type] ?? r.type}{r.hasPreliminaryContract ? " · има договор" : ""}</td>
                  <td className="pr-2">{r.propertyId ?? "—"}{r.areaM2 ? ` · ${r.areaM2} м²` : ""}</td>
                  <td className="pr-2">{r.contactEmail}</td>
                  <td className="whitespace-pre-line">{r.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
