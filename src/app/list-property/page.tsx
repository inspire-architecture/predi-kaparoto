import { notFound } from "next/navigation";
import { config } from "@/lib/config";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentAccount } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { fmtDate, fmtEur } from "@/components/ui";
import { ListPropertyForm } from "@/components/ListPropertyForm";
import type { ListingSubmission } from "@/lib/types";

export const metadata = { title: "Листвай имот — Преди капарото" };

const STATUS: Record<ListingSubmission["status"], { label: string; cls: string }> = {
  pending_review: { label: "Чака преглед", cls: "bg-amber-soft text-amber" },
  published: { label: "Публикувана", cls: "bg-brand-soft text-brand-ink" },
  rejected: { label: "Отказана", cls: "bg-panel text-ink-soft" },
};

export default async function ListPropertyPage() {
  if (!config.catalogEnabled) notFound();
  const account = await currentAccount();
  if (!account) redirect("/login?next=/list-property");
  const subs = await (await getStore()).listSubmissionsByOwner(account.id);
  return (
    <div className="mx-auto grid max-w-[1180px] gap-3 lg:grid-cols-[1fr_1.4fr]">
      <section className="panel-dark flex flex-col gap-8 p-8 sm:p-10">
        <div>
          <p className="eyebrow !text-white/50">Листвай имот</p>
          <h1 className="display mt-4 text-4xl sm:text-5xl">Безплатно.<br />Без комисиона.</h1>
        </div>
        <ul className="space-y-3 text-sm text-white/75">
          <li>— Листването е безплатно за собственици и агенции.</li>
          <li>— Не продаваме по-добра позиция. Купувачите подреждат резултатите по свои критерии.</li>
          <li>— Преглеждаме всяка обява, преди да се покаже. Не публикуваме телефони и имейли — купувачите пишат през линка към твоята обява.</li>
          <li>— Ако купувач поръча проверка на имота, докладът е независим и не се показва на теб.</li>
        </ul>
        <Link href="/how-we-earn" className="text-sm text-white underline underline-offset-4">Как печелим →</Link>
      </section>
      <section className="card bg-surface p-6 sm:p-10">
        <ListPropertyForm />
      </section>
      <section className="card p-6 lg:col-span-2" data-testid="my-submissions">
        <h2 className="mb-4 text-lg font-bold uppercase">Твоите обяви</h2>
        {subs.length === 0 ? <p className="text-sm text-ink-faint">Още нямаш подадени обяви.</p> : (
          <ul className="divide-y divide-line border-y border-line">
            {subs.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <span><b className="text-ink">{s.title}</b> · {s.district} · {fmtEur(s.priceEur)} · <span className="text-ink-faint">{fmtDate(s.createdAt)}</span></span>
                <span className="flex items-center gap-3">
                  {s.status === "rejected" && s.reviewNote && <span className="text-ink-faint">{s.reviewNote}</span>}
                  {s.status === "published" && s.propertyId && <Link className="text-brand underline" href={`/property/${s.propertyId}`}>Виж</Link>}
                  <span className={`px-2 py-1 text-xs font-semibold ${STATUS[s.status].cls}`}>{STATUS[s.status].label}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
