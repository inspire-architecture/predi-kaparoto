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

  const landing = sp.go !== "1";
  const Heading = landing ? "h2" : "h1";

  return (
    <div className="space-y-3">
      {landing && <Hero total={props.length} />}
      {landing && <Features />}

      <section id="search" className="scroll-mt-24 rounded-[26px] bg-panel/60 p-3 sm:p-5">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3 px-2 pt-2">
        <div>
          <p className="eyebrow">Търсене · безплатно, без регистрация</p>
          <Heading className={`display mt-2 ${landing ? "text-2xl sm:text-3xl" : "text-3xl sm:text-4xl"}`}>{landing ? "Започни с критериите си" : "Намери своя имот"}</Heading>
        </div>
        <p className="max-w-sm text-sm text-ink-soft">Само апартаменти за продажба в София. Ние сме на твоя страна, дори да решиш да не купиш.</p>
      </div>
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
                  <input type="checkbox" name="district" value={d} defaultChecked={vs("district").includes(d)} className="accent-ink" />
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
                  <input type="checkbox" name="condition" value={c} defaultChecked={vs("condition").includes(c)} className="accent-ink" />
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
          {(landing ? results.slice(0, 3) : results).map((r) => (
            <ResultCard key={r.property.id} r={r} />
          ))}
          {landing && results.length > 3 && (
            <Link href="/?go=1#search" className="btn-dark w-full py-3">Виж всички {results.length} имота ↗</Link>
          )}
        </div>
      </div>
      </section>

      {landing && <Steps />}
      {landing && <Pricing />}
      {landing && <Faq />}
      {landing && <FinalCta />}
    </div>
  );
}

function Hero({ total }: { total: number }) {
  return (
    <section className="card relative overflow-hidden p-6 sm:p-10 lg:p-14">
      <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <p className="eyebrow">Независим помощник за купувачи · София</p>
          <h1 className="display mt-5 text-[2.7rem] sm:text-6xl lg:text-[4.6rem]">
            Провери имота преди капарото<span className="text-brand">.</span>
          </h1>
          <p className="mt-6 max-w-lg text-base text-ink-soft sm:text-lg">
            Търсиш, сравняваш и проверяваш апартамент от твоята страна на масата. Не продаваме имоти и не взимаме комисиона.
          </p>
          <div className="mt-8 flex flex-wrap gap-2">
            <a href="#search" className="btn-primary px-6 py-3.5">Започни търсене ↗</a>
            <a href="#pricing" className="btn-secondary px-6 py-3.5">Виж цените</a>
          </div>
          <ul className="mt-8 flex flex-wrap gap-2 text-xs text-ink-soft">
            {["Една карта за имот, всички оферти", "Ясно какво не знаем", `${total} имота в пилота`].map((c) => (
              <li key={c} className="rounded-full bg-panel px-3 py-1.5">{c}</li>
            ))}
          </ul>
        </div>
        <div className="relative">
          <div className="aspect-square overflow-hidden rounded-[32px] bg-[#f6f6f4]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/hero-block.webp" alt="Илюстрация: жилищна сграда, сглобена от тухлички" className="h-full w-full object-cover" width={1000} height={1000} />
          </div>
          <div className="absolute -bottom-3 left-4 right-4 flex items-center justify-between gap-3 rounded-[22px] bg-ink px-5 py-4 text-white sm:left-8 sm:right-auto">
            <div>
              <p className="text-xs text-white/60">Доклад за един имот</p>
              <p className="text-2xl font-extrabold tracking-tight">19 €<span className="ml-2 text-xs font-medium text-white/60">без абонамент</span></p>
            </div>
            <span aria-hidden className="grid h-10 w-10 place-items-center rounded-full bg-brand text-ink">↗</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Features() {
  const items = [
    { icon: "⌕", t: "Търсене", d: "Задължителни и желателни условия. Една карта за имот с всички оферти, цени и дата на проверка." },
    { icon: "⇄", t: "Сравнение", d: "Запази и сравни до 3 имота един до друг. Добави и външна обява с линк." },
    { icon: "✓", t: "Проверка", d: "Качи план и снимки. Докладът показва потвърдено, разминаване и непроверено." },
  ];
  return (
    <section className="panel-dark relative overflow-hidden p-6 sm:p-10 lg:p-14">
      <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr] lg:items-end">
        <div>
          <p className="eyebrow !text-brand">Какво получаваш</p>
          <h2 className="display mt-4 text-4xl sm:text-5xl">От обявата до решението<span className="text-brand">.</span></h2>
        </div>
        <p className="max-w-md text-white/65 lg:justify-self-end">
          Показваме какво е потвърдено, какво се разминава и какво не знаем. Без присъди и без натиск.
        </p>
      </div>
      <div className="mt-10 grid gap-3 md:grid-cols-3">
        {items.map((i, n) => (
          <article key={i.t} className={`rounded-[26px] bg-surface p-6 text-ink ${n === 1 ? "md:translate-y-4" : ""}`}>
            <span aria-hidden className="grid h-10 w-10 place-items-center rounded-full bg-brand-soft text-lg font-bold text-brand-ink">{i.icon}</span>
            <h3 className="mt-5 text-lg font-bold tracking-tight">{i.t}</h3>
            <p className="mt-2 text-sm text-ink-soft">{i.d}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function Steps() {
  const steps = [
    ["Опиши какво търсиш", "Бюджет, квартали, площ, спални. Маркираш кое е задължително."],
    ["Избери имот и качи материали", "План, снимки и кадастрален номер, ако го имаш. Казваме какво липсва, преди да платиш."],
    ["Получи доклада", "Три раздела и едно следващо действие. Без присъда „купи“ или „не купувай“."],
  ];
  return (
    <section className="card p-7 sm:p-12">
      <p className="eyebrow">Как работи</p>
      <h2 className="display mt-3 text-3xl sm:text-4xl">Три стъпки</h2>
      <ol className="mt-8 grid gap-3 md:grid-cols-3">
        {steps.map(([t, d], i) => (
          <li key={t} className="rounded-[22px] bg-panel p-6">
            <p className="text-xs font-bold tracking-[0.14em] text-brand-ink">СТЪПКА 0{i + 1}</p>
            <h3 className="mt-6 text-lg font-bold tracking-tight">{t}</h3>
            <p className="mt-2 text-sm text-ink-soft">{d}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Pricing() {
  return (
    <section id="pricing" className="scroll-mt-24 card p-7 sm:p-12">
      <p className="eyebrow">Цени</p>
      <h2 className="display mt-3 text-3xl sm:text-4xl">Плащаш за проверка, не за абонамент</h2>
      <div className="mt-8 grid gap-3 lg:grid-cols-3">
        <div className="rounded-[22px] bg-panel p-7">
          <p className="text-sm text-ink-soft">Търсене и сравнение</p>
          <p className="display mt-4 text-5xl">0 €</p>
          <p className="mt-4 text-sm text-ink-soft">Без регистрация. Запазване и сравнение до 3 имота.</p>
        </div>
        <div className="panel-dark p-7">
          <p className="text-sm text-white/60">Доклад за един имот</p>
          <p className="display mt-4 text-5xl text-brand">19 €</p>
          <p className="mt-4 text-sm text-white/70">Проверяваме дали материалите стигат, преди да платиш. По желание +60 € за архитект при конкретен въпрос (общо 79 €).</p>
          <a href="#search" className="btn-accent mt-6">Избери имот ↗</a>
        </div>
        <div className="rounded-[22px] bg-panel p-7">
          <p className="text-sm text-ink-soft">Юрист и оглед на място</p>
          <p className="display mt-4 text-3xl">По запитване</p>
          <p className="mt-4 text-sm text-ink-soft">Отделни заявки. Казваме цена и срок, след като изясним задачата.</p>
        </div>
      </div>
    </section>
  );
}

function Faq() {
  const qa = [
    ["Продавате ли имоти?", "Не. Не сме агенция, не взимаме комисиона и агенциите не плащат за позиция в резултатите."],
    ["Проверявате ли собствеността?", "Не в автоматичния доклад. Там собствеността е отбелязана като „не е проверено“. За това е юристът."],
    ["Какви документи искате?", "План, снимки и кадастрален номер. Не искаме ЕГН, лична карта или пълен нотариален акт."],
    ["Обявената цена ли е реалната?", "Не непременно. Показваме обявената цена и историята ѝ. Цената на сделката може да е различна."],
  ];
  return (
    <section className="grid gap-3 lg:grid-cols-[1fr_1.6fr]">
      <div className="card p-7 sm:p-12">
        <p className="eyebrow">Въпроси</p>
        <h2 className="display mt-3 text-3xl sm:text-4xl">Честно и накратко</h2>
        <Link href="/how-we-work" className="mt-6 inline-block text-sm underline">Как работим ↗</Link>
      </div>
      <div className="card divide-y divide-line p-3 sm:p-6">
        {qa.map(([q, a]) => (
          <details key={q} className="group px-4 py-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
              {q}<span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-panel text-sm transition group-open:rotate-45">+</span>
            </summary>
            <p className="mt-3 text-sm text-ink-soft">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="grid overflow-hidden rounded-[36px] bg-brand lg:grid-cols-[1.1fr_1fr]">
      <div className="px-7 py-12 sm:px-12 sm:py-16">
        <h2 className="display max-w-xl text-4xl sm:text-5xl">Провери, преди да дадеш капаро.</h2>
        <div className="mt-8 flex flex-wrap gap-2">
          <a href="#search" className="btn-dark px-6 py-3.5">Започни търсене ↗</a>
          <Link href="/saved" className="btn bg-surface px-6 py-3.5 text-ink">Запазени имоти</Link>
        </div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/img/city.webp" alt="" aria-hidden className="h-56 w-full object-cover lg:h-full" loading="lazy" />
    </section>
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
                <Link href={`/property/${p.id}`} className="hover:text-brand-ink">{p.title}</Link>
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
                {active.length > 1 && <span className="ml-2 pill bg-brand-soft text-brand-ink">{active.length} оферти за същия имот</span>}
              </p>
            ) : (
              <p className="text-amber">Обявата е свалена от източника. Това не означава, че имотът е продаден.</p>
            )}
          </div>

          <div className="grid gap-3 text-sm sm:grid-cols-3">
            <Reasons title="Защо пасва" items={r.fits} icon="✓" cls="text-brand-ink" />
            <Reasons title="Не пасва" items={r.misses} icon="×" cls="text-amber" />
            <Reasons title="Не знаем" items={r.unknowns} icon="?" cls="text-ink-soft" />
          </div>

          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {r.offers.map((o) => (
              <li key={o.listingId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 truncate">{o.sourceName}</span>
                <span className="flex items-center gap-3">
                  <span className={o.status === "removed" ? "text-ink-faint line-through" : ""}>{fmtEur(o.priceEur)}</span>
                  <a href={o.url} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-ink underline-offset-2 hover:underline">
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
