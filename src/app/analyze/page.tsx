import Link from "next/link";
import { AnalyzeForm } from "@/components/HeroTabs";

export const metadata = { title: "Анализирай имот — Преди капарото" };

const STEPS = [
  ["Потвърждаваш данните", "Цена, квартал, площ, етаж, състояние, описание и план. Където не знаеш — „Не знам“."],
  ["Виждаш какво ще получиш", "Проверяваме само дали данните стигат и какво липсва. Нищо не се анализира преди плащане."],
  ["Избираш пакет и плащаш", "Basic 19 €, Pro 49 € или Premium 149 € за един имот. Анализът тръгва след потвърдено плащане."],
] as const;

export default async function AnalyzePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  let url = "";
  try { const u = new URL(sp.url ?? ""); if (u.protocol === "https:" || u.protocol === "http:") url = u.toString().slice(0, 500); } catch { /* no link */ }
  return (
    <div className="mx-auto max-w-[1180px]">
      <section className="grid gap-8 py-4 lg:grid-cols-[1fr_1.15fr] lg:items-start">
        <div>
          <p className="eyebrow">Анализирай имот</p>
          <h1 className="mt-3 text-3xl font-bold leading-tight text-brand sm:text-5xl">Данни за имота</h1>
          <ol className="mt-8 space-y-5">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="grid grid-cols-[48px_1fr] gap-3">
                <span className="numeral text-3xl leading-none">{String(i + 1).padStart(2, "0")}</span>
                <span><b className="block">{t}</b><span className="text-sm text-ink-soft">{d}</span></span>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-sm text-ink-soft"><Link href="/sample-report" className="text-brand underline">Примерен доклад за измислен имот</Link></p>
        </div>
        <AnalyzeForm url={url} />
      </section>
    </div>
  );
}
