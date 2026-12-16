import Link from "next/link";
import { redirect } from "next/navigation";
import { LinkStart } from "@/components/HeroTabs";
import { CATALOG, PACKAGE_IDS, eurLabel } from "@/lib/catalog";

type SP = Record<string, string | string[] | undefined>;

/**
 * Home: one property at a time, from a listing link. There is no property
 * catalogue or search on the public site; old search links land here.
 */
export default async function Home({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  if (Object.keys(sp).length) redirect("/");
  return (
    <div>
      <Hero />
      <WhatYouGet />
      <Steps />
      <Pricing />
      <Faq />
      <FinalCta />
    </div>
  );
}

const ARROW = "↘";

function Hero() {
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
          ["19 €", "Basic"],
          ["49 €", "Pro"],
          ["149 €", "Premium с архитект"],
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

function WhatYouGet() {
  const items = [
    ["Несъответствия в обявата", "Площ, спални, етаж, състояние — обявата срещу плана и описанието. Със източник за всяко твърдение."],
    ["Липсващи данни", "Какво не е посочено и как да го поискаш, преди да отидеш на оглед."],
    ["Въпроси за огледа", "Конкретни въпроси към продавача, според това, което липсва или не съвпада."],
    ["Ремонт и общ бюджет", "В Pro: диапазон за ремонт с допусканията и реалната сума с таксите по сделката."],
    ["Аргументи за преговори", "В Pro: само от установени факти. Не измисляме дефекти."],
    ["Становище от архитект", "В Premium: персонален преглед и писмено становище, публикувано след одобрение."],
  ];
  return (
    <section className="border-t border-line py-14">
      <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
        <h2 className="display text-3xl sm:text-4xl">Какво получаваш:</h2>
        <p className="max-w-sm text-sm text-ink-soft sm:justify-self-end">Един имот, който вече си харесал(а). Не продаваме имоти и не показваме каталог.</p>
      </div>
      <div className="mt-10 grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
        {items.map(([t, d]) => (
          <div key={t} className="bg-paper p-6">
            <h3 className="font-semibold text-brand">{t}</h3>
            <p className="mt-2 text-sm text-ink-soft">{d}</p>
          </div>
        ))}
      </div>
      <a href="/sample-report" className="btn-secondary mt-6">{ARROW} Виж примерен доклад</a>
    </section>
  );
}

function Steps() {
  const steps = [
    ["Постави линк или въведи данните", "Потвърди цена, квартал, площ, етаж и състояние. Добави план и снимки."],
    ["Виж какво можем да проверим", "Преди плащане казваме само какво стига и какво липсва. Нищо не се анализира."],
    ["Избери пакет и получи доклада", "Анализът започва след потвърдено плащане. Без присъда „купи“ или „не купувай“."],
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
    ["Продавате ли имоти?", "Не. Не сме агенция, нямаме каталог с имоти и не взимаме комисиона. Анализираме имот, който ти си избрал(а)."],
    ["Проверявате ли собствеността?", "Не в автоматичния доклад. Там собствеността е отбелязана като „не е проверено“. Проверява я адвокат партньор в пакет „Преди капарото“."],
    ["Какви документи искате?", "План, снимки и кадастрален номер. Не искаме ЕГН, лична карта или пълен нотариален акт."],
    ["Четете ли автоматично обявата?", "Не. Нямаме разрешение от сайтовете за обяви, затова въвеждаш основните данни сам(а) и добавяш описание, план и снимки."],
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
        <Link href="/analyze" className="btn-primary px-8">{ARROW} Подготви анализ</Link>
        <Link href="/sample-report" className="btn-secondary px-8">Примерен доклад</Link>
      </div>
    </section>
  );
}

