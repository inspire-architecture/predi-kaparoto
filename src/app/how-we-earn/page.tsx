import Link from "next/link";
import { PRICES, formatEur } from "@/lib/config";

export const metadata = { title: "Как печелим — Преди капарото" };

const PAID = [
  [formatEur(PRICES.reportCents), "Доклад за един имот", "Плащаш ти, купувачът. Еднократно, без абонамент."],
  [`+${formatEur(PRICES.architectAddonCents)}`, "Преглед от архитект", `Само с конкретен въпрос. Общо ${formatEur(PRICES.reportCents + PRICES.architectAddonCents)} с доклада.`],
  ["от 99 €", "Пакети от капарото до ключа", "Оглед, „Втори бюджет“, проект, приемане. Адвокатът партньор таксува отделно, по свой договор — не взимаме процент от хонорара му."],
] as const;

const NOT = [
  ["Комисиона от сделка", "Не взимаме процент от цената на имота — нито от купувача, нито от продавача."],
  ["Платена позиция", "Листването е безплатно и никой не може да плати, за да е по-горе. Подреждаме само по твоите критерии."],
  ["Продажба на данни", "Не продаваме и не предаваме контактите ти на агенции, банки или строители."],
  ["Скрити партньорски такси", "В момента нямаме партньорски такси. Ако някога препоръчаме услуга срещу такса, ще пише до нея колко получаваме."],
] as const;

export default function HowWeEarn() {
  return (
    <div className="mx-auto max-w-[1180px] space-y-3">
      <section className="card bg-surface p-8 sm:p-12">
        <p className="eyebrow">Как печелим</p>
        <h1 className="mt-4 max-w-3xl text-4xl font-bold leading-tight text-brand sm:text-5xl">Плаща само купувачът — и само за проверка, която е поръчал.</h1>
        <p className="mt-5 max-w-2xl text-ink-soft">Затова докладът няма причина да те насочва към сделка. Не зависим от това дали ще купиш имота, нито от кого.</p>
      </section>

      <section className="grid gap-3 md:grid-cols-3" data-testid="earn-paid">
        {PAID.map(([price, title, text]) => (
          <div key={title} className="card p-6">
            <p className="numeral text-4xl">{price}</p>
            <h2 className="mt-4 font-bold uppercase">{title}</h2>
            <p className="mt-2 text-sm text-ink-soft">{text}</p>
          </div>
        ))}
      </section>

      <section className="card-blue p-6 sm:p-8">
        <h2 className="text-lg font-bold uppercase">Листване на имоти</h2>
        <p className="mt-3 max-w-3xl text-sm text-ink-soft">Собственици и агенции листват <b className="text-ink">безплатно</b>. Преглеждаме всяка обява, преди да се покаже. Листването не влияе на подреждането в търсенето и на съдържанието на докладите.</p>
        <Link href="/list-property" className="btn-primary mt-5 inline-flex">↘ Листвай имот</Link>
      </section>

      <section className="panel-dark p-6 sm:p-10" data-testid="earn-not">
        <h2 className="text-lg font-bold uppercase">От какво не печелим</h2>
        <ul className="mt-6 grid gap-px bg-white/15 sm:grid-cols-2">
          {NOT.map(([t, d]) => (
            <li key={t} className="bg-ink p-5">
              <p className="font-semibold">✕ {t}</p>
              <p className="mt-2 text-sm text-white/70">{d}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="card p-6 sm:p-8">
        <h2 className="text-lg font-bold uppercase">Как пазим независимостта, когато продаваме и проект</h2>
        <ul className="mt-4 space-y-3 text-sm text-ink-soft">
          <li><b className="text-ink">Проект — само след договор.</b> Интериорен проект предлагаме едва след подписан предварителен договор, така че архитектът, който проверява имота, няма интерес да го купиш.</li>
          <li><b className="text-ink">Кредитът важи за всеки имот.</b> Платеното за оглед и „Втори бюджет“ се приспада и ако се откажеш и купиш друг имот.</li>
          <li><b className="text-ink">Без такси от фирми.</b> Не взимаме пари от строители, ремонтни фирми или мебелни магазини, които препоръчваме.</li>
        </ul>
        <Link href="/packages" className="btn-secondary mt-5 inline-flex">Виж всички пакети</Link>
      </section>
    </div>
  );
}
