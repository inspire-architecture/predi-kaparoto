import Link from "next/link";
import { redirect } from "next/navigation";
import { getStore } from "@/lib/store";
import { CONDITIONS, DISTRICTS, parseCriteria, search, type MatchResult } from "@/lib/search";
import { track } from "@/lib/analytics";
import { DemoBadge, PropertyVisual, fmtDate, fmtEur } from "@/components/ui";
import { SaveButtons } from "@/components/SaveButtons";
import { LinkStart } from "@/components/HeroTabs";
import { CATALOG, PACKAGE_IDS, eurLabel } from "@/lib/catalog";
import { parseNaturalQuery } from "@/lib/nlSearch";

type SP = Record<string, string | string[] | undefined>;

export default async function SearchPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  // Plain-words search: turn the sentence into filters once, then show what was understood.
  if (typeof sp.q === "string" && sp.q.trim() && sp.parsed !== "1") {
    const parsed = parseNaturalQuery(sp.q);
    const u = new URLSearchParams({ go: "1", parsed: "1", q: sp.q.trim().slice(0, 500) });
    for (const [k, val] of Object.entries(parsed.params)) (Array.isArray(val) ? val : [val]).forEach((x) => u.append(k, x));
    redirect(`/?${u.toString()}#search`);
  }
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
    <div>
      {landing && <Hero total={props.length} />}
      {landing && <Features />}
      {landing && <About />}

      <section id="search" className={`scroll-mt-24 ${landing ? "border-t border-line py-14" : ""}`}>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Търсене · безплатно, без регистрация</p>
          <Heading className={`display mt-2 ${landing ? "text-2xl sm:text-3xl" : "text-3xl sm:text-4xl"}`}>{landing ? "Търсене:" : "Намери своя имот"}</Heading>
        </div>
        <p className="max-w-sm text-sm text-ink-soft">Само апартаменти за продажба в София. Ние сме на твоя страна, дори да решиш да не купиш.</p>
      </div>
      <form method="get" className="mb-6 flex flex-wrap gap-3" data-testid="words-search">
        <input type="hidden" name="go" value="1" />
        <input name="q" className="field min-w-0 flex-1" maxLength={500} defaultValue={v("q")} placeholder="Опиши с думи: тристаен в Лозенец до 250 000 евро, близо до метро" aria-label="Търсене с думи" />
        <button className="btn-secondary">Търси с думи</button>
      </form>
      {v("q") && <QueryExplain text={v("q")} />}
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
            <div className="grid max-h-44 grid-cols-2 gap-x-3 gap-y-1 overflow-y-auto rounded-none border border-line p-2.5 text-sm">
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

const ARROW = "↘";

function QueryExplain({ text }: { text: string }) {
  const p = parseNaturalQuery(text);
  return (
    <div className="mb-6 border border-brand/45 bg-surface p-4 text-sm" data-testid="query-explain">
      <p className="text-ink-faint">„{text.slice(0, 200)}“</p>
      <p className="mt-2"><b>Разбрахме:</b> {p.understood.length ? p.understood.join(" · ") : "нищо, което можем да превърнем във филтър — използвай филтрите вляво"}</p>
      {p.notYet.length > 0 && <p className="mt-1 text-ink-soft"><b className="text-amber">Още не филтрираме по:</b> {p.notYet.join(", ")}. Провери ги в обявата или на огледа.</p>}
    </div>
  );
}

function Hero({ total }: { total: number }) {
  return (
    <section>
      <div className="grid gap-8 lg:grid-cols-[1fr_1.05fr] lg:items-end">
        <div>
          <h1 className="text-[2.6rem] font-semibold leading-[1.04] tracking-[-0.035em] text-brand sm:text-6xl lg:text-[4.6rem]">
            Струва ли си този имот?
          </h1>
          <p className="mt-6 max-w-md text-sm text-ink-soft sm:text-base">
            Постави линк към обявата и виж какво можеш да провериш преди оглед или капаро.
          </p>
          <a href="/sample-report" className="mt-5 inline-block text-sm text-brand underline underline-offset-4">Примерен доклад за измислен имот →</a>
        </div>
        <LinkStart />
      </div>
      <div className="mt-8 border border-line">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/hero-city.webp" alt="Илюстрация: квартал от панелни блокове и къщи, сглобен от тухлички" className="block h-48 w-full object-cover sm:h-72" width={1800} height={595} />
      </div>
      <dl className="grid grid-cols-2 gap-y-8 py-14 text-center sm:grid-cols-4">
        {[
          ["0 €", "Чернова и калкулатори"],
          ["19 €", "Basic — един имот"],
          ["3", "Имота в сравнението"],
          [String(total), "Демо имота в пилота"],
        ].map(([n, l]) => (
          <div key={l}>
            <dt className="numeral text-5xl sm:text-6xl">{n}</dt>
            <dd className="mt-2 text-xs font-semibold text-brand sm:text-sm">{l}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Tile({ title, href, children }: { title: string; href: string; children?: React.ReactNode }) {
  return (
    <a href={href} className="card-blue group flex min-h-44 flex-col justify-between p-5 transition hover:bg-brand-soft sm:min-h-52 sm:p-6">
      <div>
        <h3 className="text-lg font-medium text-brand">{title}</h3>
        {children && <p className="mt-2 text-sm text-ink-soft">{children}</p>}
      </div>
      <span className="text-xs font-semibold text-brand">{ARROW} Научи повече</span>
    </a>
  );
}

function Features() {
  return (
    <section className="border-t border-line py-14">
      <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
        <h2 className="display text-3xl sm:text-4xl">Какво правим:</h2>
        <p className="max-w-sm text-sm text-ink-soft sm:justify-self-end">
          Всичко от първото търсене до проверката на материала, преди да платиш капаро.
        </p>
      </div>
      <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Tile title="Търсене" href="/?go=1#search">Задължителни и желателни условия. Една карта за имот с всички оферти.</Tile>
        <Tile title="Сравнение" href="/saved">До 3 имота един до друг, включително външна обява.</Tile>
        <a href="#pricing" className="mx-auto grid aspect-square w-full max-w-[15rem] place-items-center rounded-full bg-brand text-sm font-semibold text-white transition hover:bg-[#002be0] sm:max-w-none lg:w-[85%]">
          {ARROW} Виж цените
        </a>
        <a href="/how-we-work" className="relative flex min-h-44 flex-col justify-between overflow-hidden bg-brand p-5 text-white sm:min-h-52 sm:p-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/block-blue.webp" alt="" aria-hidden className="absolute -right-6 -bottom-8 h-[115%] w-auto opacity-90" />
          <h3 className="relative text-lg font-medium">Доклад преди капаро</h3>
          <span className="relative text-xs font-semibold">{ARROW} Научи повече</span>
        </a>
        <Tile title="Преглед от архитект" href="/how-we-work">По желание, само при конкретен въпрос към плана.</Tile>
        <Tile title="Юрист и оглед" href="/how-we-work">Отделни заявки. Цена и срок след изясняване.</Tile>
      </div>
    </section>
  );
}

function About() {
  return (
    <section className="border-t border-line py-14">
      <h2 className="display text-3xl text-brand sm:text-4xl">За нас:</h2>
      <div className="mt-8 grid gap-6 md:grid-cols-[1.4fr_1fr]">
        <div className="border border-line bg-surface">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/block-gray.webp" alt="Илюстрация: жилищна сграда, сглобена от тухлички" className="mx-auto block h-72 w-auto object-contain sm:h-96" loading="lazy" width={900} height={900} />
        </div>
        <div className="flex flex-col justify-between gap-6">
          <div>
            <p className="font-medium text-brand">Преди капарото</p>
            <p className="mt-3 text-sm text-ink-soft">
              Не продаваме имоти и не взимаме комисиона. Агенциите не плащат за позиция. Показваме обявената цена и историята ѝ,
              отбелязваме какво е потвърдено и какво не знаем, и казваме какво липсва, преди да платиш.
            </p>
          </div>
          <a href="/how-we-work" className="btn-primary w-full">{ARROW} Как работим</a>
        </div>
      </div>
    </section>
  );
}

function Steps() {
  const steps = [
    ["Опиши какво търсиш", "Бюджет, квартали, площ, спални. Маркираш кое е задължително."],
    ["Избери имот и качи материали", "План, снимки и кадастрален номер. Казваме какво липсва, преди да платиш."],
    ["Получи доклада", "Три раздела и едно следващо действие. Без присъда „купи“ или „не купувай“."],
  ];
  return (
    <section className="relative overflow-hidden border-t border-line py-14">
      <svg aria-hidden viewBox="0 0 1200 220" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 top-24 h-40 w-full">
        <path d="M0 170 C 180 230, 300 40, 470 80 S 760 200, 900 90 S 1120 10, 1200 60" fill="none" stroke="#0a3cff" strokeWidth="14" strokeLinecap="round" />
      </svg>
      <h2 className="display relative text-3xl text-brand sm:text-4xl">Как работи</h2>
      <ol className="relative mt-32 grid gap-10 sm:mt-40 md:grid-cols-3">
        {steps.map(([t, d], i) => (
          <li key={t}>
            <p className="numeral text-6xl sm:text-7xl">0{i + 1}</p>
            <h3 className="mt-3 text-sm font-semibold text-brand">{t}</h3>
            <p className="mt-1 max-w-xs text-sm text-ink-soft">{d}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Pricing() {
  return (
    <section id="pricing" className="scroll-mt-24 border-t border-line py-14">
      <h2 className="display text-3xl sm:text-4xl">Цени:</h2>
      <p className="mt-3 max-w-md text-sm text-ink-soft">Три еднократни пакета за един имот. Без абонамент.</p>
      <div className="mt-10 grid gap-3 lg:grid-cols-3">
        {PACKAGE_IDS.map((id) => {
          const d = CATALOG[id];
          const mid = id === "pro";
          return (
            <div key={id} className={mid ? "bg-brand p-7 text-white" : "card-blue p-7"}>
              <p className={`text-sm font-semibold ${mid ? "" : "text-brand"}`}>{d.name}</p>
              <p className={mid ? "mt-6 text-6xl font-light leading-none tracking-[-0.04em]" : "numeral mt-6 text-6xl"}>{eurLabel(d.priceCents)}</p>
              <p className={`mt-6 text-sm ${mid ? "text-white/85" : "text-ink-soft"}`}>{d.summary}</p>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-sm text-ink-soft">Еднократно, за един имот. Анализът започва след плащане. <a href="/packages" className="text-brand underline">Адвокат, оглед и следващи стъпки</a></p>
    </section>
  );
}

function Faq() {
  const qa = [
    ["Продавате ли имоти?", "Не. Не сме агенция, не взимаме комисиона и агенциите не плащат за позиция в резултатите."],
    ["Проверявате ли собствеността?", "Не в автоматичния доклад. Там собствеността е отбелязана като „не е проверено“. Проверява я адвокат партньор в пакет „Преди капарото“."],
    ["Какви документи искате?", "План, снимки и кадастрален номер. Не искаме ЕГН, лична карта или пълен нотариален акт."],
    ["Обявената цена ли е реалната?", "Не непременно. Показваме обявената цена и историята ѝ. Цената на сделката може да е различна."],
    ["Какво става, ако материалите не стигат?", "Казваме точно какво липсва и не предлагаме плащане, докато не го добавиш."],
  ];
  return (
    <section className="panel-dark -mx-4 grid gap-10 px-4 py-14 sm:-mx-6 sm:px-6 lg:grid-cols-[1fr_1.6fr] lg:px-10">
      <h2 className="display text-3xl sm:text-4xl">Чести въпроси</h2>
      <div className="border-t border-white/20">
        {qa.map(([q, a]) => (
          <details key={q} className="group border-b border-white/20">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-3 py-4 text-sm transition hover:bg-brand group-open:bg-brand">
              {q}<span aria-hidden className="shrink-0 transition group-open:rotate-90">↗</span>
            </summary>
            <p className="px-3 py-4 text-sm text-white/75">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="grid gap-6 border-t border-line py-14 sm:grid-cols-2 sm:items-end">
      <h2 className="display text-3xl sm:text-4xl">Провери, преди да дадеш капаро</h2>
      <div className="flex flex-wrap gap-2 sm:justify-end">
        <a href="#search" className="btn-primary px-8">{ARROW} Започни търсене</a>
        <Link href="/saved" className="btn-secondary px-8">Запазени имоти</Link>
      </div>
    </section>
  );
}

function Filter({ label, imp, impValue, children }: { label: string; imp: string; impValue: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <legend className="text-sm font-medium">{label}</legend>
        <select name={imp} defaultValue={impValue || "nice"} aria-label={`${label}: важност`} className="rounded-none border border-line bg-paper px-1.5 py-0.5 text-xs text-ink-soft">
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

          <ul className="divide-y divide-line rounded-none border border-line text-sm">
            {r.offers.map((o) => (
              <li key={o.listingId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 truncate">{o.sourceName}</span>
                <span className="flex items-center gap-3">
                  <span className={o.status === "removed" ? "text-ink-faint line-through" : ""}>{fmtEur(o.priceEur)}</span>
                  {o.url && (
                    <a href={o.url} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-ink underline-offset-2 hover:underline">
                      Оригинал ↗
                    </a>
                  )}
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
