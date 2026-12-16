import { Calculators } from "@/components/Calculators";

export const metadata = { title: "Калкулатори — Преди капарото" };

export default async function CalculatorsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const price = Number(sp.price), area = Number(sp.area);
  return (
    <div className="mx-auto max-w-[1180px] space-y-3">
      <section className="card bg-surface p-8 sm:p-10 print:p-0">
        <p className="eyebrow">Калкулатори</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-bold leading-tight text-brand sm:text-5xl">Колко ще ти струва наистина</h1>
        <p className="mt-4 max-w-2xl text-ink-soft">Цената на обявата е само началото. Добави данъци, нотариус, кредит, ремонт и обзавеждане — и виж дали имотът влиза в бюджета ти. Безплатно, без регистрация. Всяко число може да се промени.</p>
      </section>
      <Calculators initialPrice={price >= 10000 && price <= 10_000_000 ? price : undefined} initialArea={area >= 10 && area <= 1000 ? area : undefined} />
    </div>
  );
}
