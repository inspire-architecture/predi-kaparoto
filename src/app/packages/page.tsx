import Link from "next/link";
import { PACKAGES, STAGES, type PackageStep, type Stage } from "@/lib/packages";
import { ServiceRequestForm } from "@/components/ServiceRequestForm";

export const metadata = { title: "Пакети — Преди капарото" };

const RULES = [
  ["Всяка стъпка върши работа сама", "Не е нужно да минеш през всички. Спираш, когато имаш отговор."],
  ["Платеното преди се приспада", "Огледът се приспада от „Втори бюджет“ или проект, „Втори бюджет“ — от проект. Важи за всеки имот, включително следващия, ако се откажеш от този."],
  ["Адвокатът таксува отделно", "Правната работа е на адвокат партньор, по негов договор и фактура. Не взимаме процент от хонорара му и не даваме правни изводи."],
  ["Проект — само след договор", "Предлагаме интериорен проект едва след подписан предварителен договор. Така архитектът, който проверява имота, няма интерес да го купиш."],
  ["Без присъда", "Никоя стъпка не казва „купи“ или „не купувай“. Получаваш проверени факти, отворени въпроси и източник за всяко число."],
] as const;

export default function PackagesPage() {
  const stages = Object.keys(STAGES) as Stage[];
  return (
    <div className="mx-auto max-w-[1180px] space-y-3">
      <section className="card bg-surface p-8 sm:p-12">
        <p className="eyebrow">Пакети</p>
        <h1 className="mt-4 max-w-3xl text-4xl font-bold leading-tight text-brand sm:text-5xl">От първата обява до ключа — плащаш само стъпката, която ти трябва.</h1>
        <p className="mt-5 max-w-2xl text-ink-soft">Девет стъпки: проверка на имота, правна сигурност преди капарото, бюджет и проект за довършване. Стъпки 0–2 се плащат онлайн. За стъпки 3–8 изпращаш заявка и получаваш цена и срок, преди да платиш каквото и да е.</p>
        <p className="mt-4 inline-block bg-amber-soft px-3 py-1.5 text-xs text-amber">Пилотни цени. Местата за огледи и проекти всеки месец са ограничени.</p>
      </section>

      <section className="grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-5" data-testid="package-rules">
        {RULES.map(([t, d]) => (
          <div key={t} className="bg-paper p-5">
            <p className="text-sm font-bold">{t}</p>
            <p className="mt-2 text-xs leading-relaxed text-ink-soft">{d}</p>
          </div>
        ))}
      </section>

      <details id="checklist" className="card scroll-mt-24 bg-surface p-6 sm:p-8" data-testid="checklist">
        <summary className="cursor-pointer text-lg font-bold uppercase">Безплатен чеклист: какво да поискаш преди капарото</summary>
        <div className="mt-5 grid gap-6 text-sm text-ink-soft md:grid-cols-2">
          <div>
            <p className="font-semibold text-ink">За всеки имот</p>
            <ul className="mt-2 list-inside list-disc space-y-1.5">
              <li>Копие от документа за собственост на продавача</li>
              <li>Схема на самостоятелния обект от кадастъра</li>
              <li>План или схема с размери на помещенията</li>
              <li>Удостоверение за данъчна оценка</li>
              <li>Удостоверение за тежести от Имотния регистър (или поръчай проверка от адвокат)</li>
              <li>Дали има задължения към етажната собственост</li>
            </ul>
          </div>
          <div>
            <p className="font-semibold text-ink">При ново строителство и „на зелено“</p>
            <ul className="mt-2 list-inside list-disc space-y-1.5">
              <li>Разрешение за строеж и на какъв етап е сградата (Акт 14, 15, 16)</li>
              <li>Документ за правото на строеж на инвеститора</li>
              <li>Спецификация: в какво състояние се предава жилището</li>
              <li>Срокове и неустойки в договора, ако строителството закъснее</li>
              <li>Каква част от цената се плаща преди Акт 16</li>
            </ul>
          </div>
        </div>
        <p className="mt-5 text-xs text-ink-faint">Това е списък, не правен съвет. Не изпращай на никого ЕГН или копие на лична карта, за да получиш тези документи.</p>
      </details>

      {stages.map((s) => (
        <section key={s} className="pt-8" aria-labelledby={`stage-${s}`}>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2 border-b border-ink pb-3">
            <h2 id={`stage-${s}`} className="display text-2xl sm:text-3xl">{STAGES[s].title}</h2>
            <p className="text-sm text-ink-soft">{STAGES[s].hint}</p>
          </div>
          <ol className="space-y-3">
            {PACKAGES.filter((p) => p.stage === s).map((p) => <Step key={p.id} p={p} />)}
          </ol>
        </section>
      ))}

      <section className="panel-dark mt-8 p-6 sm:p-10">
        <h2 className="text-lg font-bold uppercase">Не знаеш откъде да започнеш?</h2>
        <p className="mt-3 max-w-2xl text-sm text-white/75">Ако си харесал(а) имот — започни с чернова и Basic за 19 €. Ако вече преговаряш за капаро — пакет „Преди капарото“. Ако жилището е на шпакловка и замазка — „Втори бюджет“.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/analyze" className="btn bg-white text-ink hover:bg-brand-soft">↘ Подготви анализ</Link>
          <a href="#step-pre_deposit" className="btn-primary">Преди капарото</a>
          <a href="#step-second_budget" className="btn border border-white/40 text-white hover:bg-white/10">Втори бюджет</a>
        </div>
      </section>
    </div>
  );
}

function Step({ p }: { p: PackageStep }) {
  const featured = p.id === "pre_deposit";
  return (
    <li id={`step-${p.id}`} className={`scroll-mt-24 grid gap-6 p-6 sm:p-8 lg:grid-cols-[72px_1fr_280px] ${featured ? "border-2 border-brand bg-surface" : "card bg-surface"}`} data-testid={`step-${p.id}`}>
      <p className="numeral text-5xl leading-none">{String(p.n).padStart(2, "0")}</p>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-xl font-bold">{p.title}</h3>
          {featured && <span className="bg-brand px-2 py-0.5 text-xs font-semibold text-white">Най-голям риск</span>}
        </div>
        <p className="mt-2 text-sm text-ink-soft">{p.short}</p>
        <ul className="mt-4 space-y-1.5 text-sm">
          {p.includes.map((x) => <li key={x} className="flex gap-2"><span className="text-brand">✓</span><span>{x}</span></li>)}
          {p.notIncluded?.map((x) => <li key={x} className="flex gap-2 text-ink-faint"><span>—</span><span>Не включва: {x}</span></li>)}
        </ul>
        <p className="mt-4 text-xs text-ink-faint">Изпълнява: {p.by}</p>
      </div>
      <div className="flex flex-col gap-3 lg:border-l lg:border-line lg:pl-6">
        <p className="text-4xl font-light leading-none tracking-[-0.03em] text-brand">{p.priceLabel}</p>
        {p.partnerFee && <p className="text-xs text-ink-soft">+ {p.partnerFee}</p>}
        {p.credit && <p className="text-xs text-ink-soft">{p.credit}</p>}
        {p.requestable ? (
          <details className="group mt-auto">
            <summary className="btn-primary w-full cursor-pointer list-none">Заявка</summary>
            <ServiceRequestForm only={p.id} />
          </details>
        ) : (
          <Link href="/analyze" className="btn-secondary mt-auto w-full">{p.id === "free" ? "Започни" : "Подготви анализ"}</Link>
        )}
      </div>
    </li>
  );
}
