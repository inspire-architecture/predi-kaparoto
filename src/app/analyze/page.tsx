import Link from "next/link";
import { HeroTabs } from "@/components/HeroTabs";

export const metadata = { title: "Анализирай имот — Преди капарото" };

const STEPS = [
  ["Данни", "Линк, цена, площ и текст от обявата. На следваща стъпка — план, снимки, PDF или скрийншоти."],
  ["Безплатна проверка", "Казваме какво можем да проверим с наличния материал и какво липсва. Без плащане, ако не стига."],
  ["Доклад", "19 € — обявата срещу плана, разминавания, непроверено и една следваща стъпка. Без присъда „купи“."],
] as const;

export default function AnalyzePage() {
  return (
    <div className="mx-auto max-w-[1180px] space-y-3">
      <section className="grid gap-8 py-4 lg:grid-cols-[1fr_1.05fr] lg:items-start">
        <div>
          <p className="eyebrow">Анализирай имот</p>
          <h1 className="mt-3 text-4xl font-bold leading-tight text-brand sm:text-5xl">Един имот, всичко, което може да се провери</h1>
          <ol className="mt-8 space-y-5">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="grid grid-cols-[48px_1fr] gap-3">
                <span className="numeral text-3xl leading-none">{String(i + 1).padStart(2, "0")}</span>
                <span><b className="block">{t}</b><span className="text-sm text-ink-soft">{d}</span></span>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-sm text-ink-soft">Искаш да видиш какво получаваш? <Link href="/sample-report" className="text-brand underline">Примерен анализ</Link> · <Link href="/calculators" className="text-brand underline">Калкулатор на реалната инвестиция</Link></p>
        </div>
        <HeroTabs initial="analyze" />
      </section>
    </div>
  );
}
