import Link from "next/link";
import { notFound } from "next/navigation";
import { buildSampleReport } from "@/lib/report/sample";
import { ReportView } from "@/components/ReportView";
import { fmtEur } from "@/components/ui";

export const metadata = { title: "Примерен анализ — Преди капарото" };

export default async function SampleReportPage() {
  const s = await buildSampleReport();
  if (!s) notFound();
  const calc = new URLSearchParams();
  if (s.priceEur) calc.set("price", String(s.priceEur));
  if (s.areaNet) calc.set("area", String(s.areaNet));
  return (
    <div className="mx-auto max-w-[1000px] space-y-6">
      <p className="bg-amber-soft px-4 py-3 text-sm text-amber" data-testid="sample-banner">
        Примерен анализ на <b>демо имот</b> с измислени данни. Показва формата на доклада — не е информация за реален имот.
      </p>
      <div>
        <p className="eyebrow">Примерен анализ</p>
        <h1 className="mt-2 text-3xl font-bold text-brand sm:text-4xl">{s.title}</h1>
        <p className="mt-2 text-sm text-ink-soft">{s.priceEur ? `Обявена цена ${fmtEur(s.priceEur)}` : "Без активна оферта"}{s.areaNet ? ` · ${s.areaNet} m² по обявата` : ""}</p>
      </div>
      <ReportView report={s.report} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Link href={`/calculators?${calc.toString()}`} className="card-blue p-5 hover:bg-brand-soft"><b className="text-brand">Реална инвестиция за този имот →</b><p className="mt-1 text-sm text-ink-soft">Данъци, нотариус, ремонт и обзавеждане — с цената и площта отгоре.</p></Link>
        <Link href="/analyze" className="bg-brand p-5 text-white"><b>Анализирай свой имот →</b><p className="mt-1 text-sm text-white/85">Започни безплатно. Плащаш 19 € само ако материалът е достатъчен.</p></Link>
      </div>
    </div>
  );
}
