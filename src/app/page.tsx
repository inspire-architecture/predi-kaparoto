import Link from "next/link";
import { getStore } from "@/lib/store";
import { CONDITIONS, DISTRICTS, parseCriteria, search, type MatchResult } from "@/lib/search";
import { track } from "@/lib/analytics";
import { DemoBadge, PropertyVisual, fmtDate, fmtEur } from "@/components/ui";
import { SaveButtons } from "@/components/SaveButtons";

type SP = Record<string, string | string[] | undefined>;

export default async function SearchPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const criteria = parseCriteria(sp);
  const store = await getStore();
  const [props, listings, sources] = await Promise.all([store.listPublicProperties(), store.listListings(), store.listSources()]);
  const { results, excludedByMust } = search(props, listings, sources, criteria);
  if (sp.go === "1") await track("search");

  const v = (k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined)) ?? "";
  const vs = (k: string) => (sp[k] === undefined ? [] : Array.isArray(sp[k]) ? (sp[k] as string[]) : [sp[k] as string]);

  return (
    <div className="space-y-8">
      <section className="max-w-2xl">
        <h1 className="h-serif text-3xl leading-tight text-ink sm:text-4xl">Намери своя имот.</h1>
        <p className="mt-2 text-ink-soft">
          Ние сме на твоя страна, дори да решиш да не купиш. Търсенето е безплатно и без регистрация — само апартаменти за продажба в София.
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <form method="get" className="card h-fit space-y-5 p-5 lg:sticky lg:top-24" aria-label="Филтри">
          <input type="hidden" name="go" value="1" />
          <p className="text-xs text-ink-faint">
            За всеки филтър избери дали е <b>задължителен</b> (имотите, които със сигурност не го покриват, отпадат) или <b>желателен</b> (влияе само на подредбата).
          </p>

          <Filter label="Бюджет до (€)" imp="budget_imp" impValue={v("budget_imp") || "must"}>
            <input className="field" name="budget" inputMode="numeric" placeholder="напр. 180000" defaultValue={v("budget")} />
          </Filter>

          <Filter label="Квартали" imp="district_imp" impValue={v("district_imp")}>
            <div className="grid max-h-44 grid-cols-2 gap-x-3 gap-y-1 overflow-y-auto rounded-xl border border-line p-2.5 text-sm">
              {DISTRICTS.map((d) => (
                <label key={d} className="flex items-center gap-2">
                  <input type="checkbox" name="district" value={d} defaultChecked={vs("district").includes(d)} className="accent-sage" />
                  {d}
                </label>
              ))}
            </div>
          </Filter>

          <Filter label="Използваема площ от (m²)" imp="area_imp" impValue={v("area_imp")}>
            <input className="field" name="area" inputMode="numeric" placeholder="напр. 65" defaultValue={v("area")} />
          </Filter>

          <Filter label="Отделни спални, поне" imp="bedrooms_imp" impValue={v("bedrooms_imp")}>
            <select className="field" name="bedrooms" defaultValue={v("bedrooms")}>
              <option value="">без значение</option>
              <option value="1">1</option>
              <option value="2">2</option>
              <option value="3">3</option>
            </select>
          </Filter>

          <Filter label="Състояние" imp="condition_imp" impValue={v("condition_imp")}>
            <div className="grid grid-cols-2 gap-1 text-sm">
              {CONDITIONS.map((c) => (
                <label key={c} className="flex items-center gap-2">
                  <input type="checkbox" name="condition" value={c} defaultChecked={vs("condition").includes(c)} className="accent-sage" />
                  {c}
                </label>
              ))}
            </div>
          </Filter>

          <Filter label="До метро, най-много (м)" imp="metro_imp" impValue={v("metro_imp")}>
            <select className="field" name="metro" defaultValue={v("metro")}>
              <option value="">без значение</option>
              <option value="500">500 м</option>
              <option value="800">800 м</option>
              <option value="1200">1 200 м</option>
            </select>
            <p className="hint mt-1">Ползваме разстояние само когато има достоверни данни; иначе пишем „не знаем“.</p>
          </Filter>

          <div className="flex gap-2">
            <button className="btn-primary flex-1">Покажи имоти</button>
            <Link href="/" className="btn-ghost">Изчисти</Link>
          </div>
        </form>

        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-ink-soft">
            <p>
              <b className="text-ink">{results.length}</b> имота
              {excludedByMust > 0 && <> · {excludedByMust} отпаднаха по задължителни условия</>}
            </p>
            <p className="text-xs text-ink-faint">Подредбата зависи само от твоите критерии. Агенциите не плащат за позиция.</p>
          </div>
          {results.length === 0 && (
            <div className="card p-6 text-sm text-ink-soft">
              Няма имоти, които да покриват задължителните условия. Опитай да превърнеш някое от тях в „желателно“.
            </div>
          )}
          {results.map((r) => (
            <ResultCard key={r.property.id} r={r} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Filter({ label, imp, impValue, children }: { label: string; imp: string; impValue: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <legend className="text-sm font-medium">{label}</legend>
        <select name={imp} defaultValue={impValue || "nice"} aria-label={`${label}: важност`} className="rounded-lg border border-line bg-paper px-1.5 py-0.5 text-xs text-ink-soft">
          <option value="must">задължително</option>
          <option value="nice">желателно</option>
        </select>
      </div>
      {children}
    </fieldset>
  );
}

function ResultCard({ r }: { r: MatchResult }) {
  const p = r.property;
  const active = r.offers.filter((o) => o.status === "active");
  return (
    <article className="card overflow-hidden p-4 sm:p-5" data-testid="result-card">
      <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
        <PropertyVisual hue={p.photoHue} demo={p.demo} label={p.title} />
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-lg font-medium text-ink">
                <Link href={`/property/${p.id}`} className="hover:text-sage-dark">{p.title}</Link>
              </h3>
              <p className="text-sm text-ink-soft">
                {p.district}
                {p.areaNet !== null ? ` · ${p.areaNet} m² използваема` : " · използваема площ: не е посочена"}
                {p.floor !== null ? ` · ет. ${p.floor}${p.totalFloors ? `/${p.totalFloors}` : ""}` : ""}
              </p>
            </div>
            {p.demo && <DemoBadge />}
          </div>

          <div className="text-sm">
            {r.activePriceMin !== null ? (
              <p>
                <span className="text-ink-faint">Обявена цена: </span>
                <b>{r.activePriceMin === r.activePriceMax ? fmtEur(r.activePriceMin) : `${fmtEur(r.activePriceMin)} – ${fmtEur(r.activePriceMax!)}`}</b>
                {active.length > 1 && <span className="ml-2 pill bg-sage-soft text-sage-dark">{active.length} оферти за същия имот</span>}
              </p>
            ) : (
              <p className="text-amber">Обявата е свалена от източника. Това не означава, че имотът е продаден.</p>
            )}
          </div>

          <div className="grid gap-3 text-sm sm:grid-cols-3">
            <Reasons title="Защо пасва" items={r.fits} icon="✓" cls="text-sage-dark" />
            <Reasons title="Не пасва" items={r.misses} icon="×" cls="text-amber" />
            <Reasons title="Не знаем" items={r.unknowns} icon="?" cls="text-ink-soft" />
          </div>

          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {r.offers.map((o) => (
              <li key={o.listingId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 truncate">{o.sourceName}</span>
                <span className="flex items-center gap-3">
                  <span className={o.status === "removed" ? "text-ink-faint line-through" : ""}>{fmtEur(o.priceEur)}</span>
                  <a href={o.url} target="_blank" rel="noopener noreferrer nofollow" className="text-sage-dark underline-offset-2 hover:underline">
                    Оригинал ↗
                  </a>
                  <span className="text-xs text-ink-faint">проверено {fmtDate(o.lastCheckedAt)}</span>
                </span>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <SaveButtons id={p.id} compact />
            <Link href={`/property/${p.id}`} className="btn-ghost">Детайли →</Link>
          </div>
        </div>
      </div>
    </article>
  );
}

function Reasons({ title, items, icon, cls }: { title: string; items: string[]; icon: string; cls: string }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-faint">{title}</p>
      {items.length === 0 ? (
        <p className="text-xs text-ink-faint">—</p>
      ) : (
        <ul className="space-y-1">
          {items.map((t) => (
            <li key={t} className="flex gap-1.5">
              <span className={cls} aria-hidden>{icon}</span>
              <span>{t}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
