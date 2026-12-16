import { config } from "@/lib/config";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getVisibleProperty } from "@/lib/access";
import { currentOwnerId } from "@/lib/session";
import { loadPropertyBundle } from "@/lib/data";
import { DemoBadge, PropertyVisual, Section, fmtDate, fmtEur } from "@/components/ui";
import { SaveButtons } from "@/components/SaveButtons";
import { ServiceRequestForm } from "@/components/ServiceRequestForm";

export default async function PropertyPage({ params }: { params: Promise<{ id: string }> }) {
  if (!config.catalogEnabled) notFound();
  const { id } = await params;
  const p = await getVisibleProperty(id, await currentOwnerId());
  if (!p) notFound();
  const { offers } = await loadPropertyBundle(p);
  const active = offers.filter((o) => o.status === "active");

  const facts: [string, string, string?][] = [
    ["Квартал", p.district],
    ["Използваема площ", p.areaNet !== null ? `${p.areaNet} m²` : "не е посочена", "по обявата"],
    ["Обща площ", p.areaGross !== null ? `${p.areaGross} m²` : "не е посочена", "по обявата"],
    [
      "Отделни спални",
      p.bedrooms === null ? "не е потвърдено" : String(p.bedrooms),
      p.bedroomsBasis === "plan" ? "по плана/схемата" : p.bedroomsBasis === "listing_text" ? "по текста на обявата, без план" : "няма план",
    ],
    ["Етаж", p.floor !== null ? `${p.floor}${p.totalFloors ? ` от ${p.totalFloors}` : ""}` : "не е посочен"],
    ["Конструкция", p.construction],
    ["Състояние", p.condition],
    ["Година", p.yearBuilt ? String(p.yearBuilt) : "не е посочена"],
    ["Метро", p.metro ? `~${p.metro.distanceM.toLocaleString("bg-BG")} м до „${p.metro.station}“` : "няма достоверни данни", p.metro?.basis],
    ["План/схема", p.hasPlan ? "има в обявата" : "няма"],
    ["Кадастрален идентификатор", p.cadastralId ?? "не е посочен"],
  ];

  return (
    <div className="space-y-6">
      <Link href="/" className="text-sm text-ink-soft hover:text-ink">← Към търсенето</Link>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <div className="card p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="h-serif text-2xl text-ink sm:text-3xl">{p.title}</h1>
                <p className="text-ink-soft">{p.addressHint}</p>
              </div>
              <div className="flex gap-2">{p.demo && <DemoBadge />}{p.ownerId && <span className="pill bg-mist text-ink-soft">добавен от теб</span>}</div>
            </div>
            <PropertyVisual hue={p.photoHue} demo={p.demo} label={p.title} />
            {p.description && <p className="mt-4 text-sm text-ink-soft">{p.description}</p>}
          </div>

          <Section title="Основни данни">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {facts.map(([k, v, basis]) => (
                <div key={k} className="border-b border-line pb-2">
                  <dt className="text-ink-faint">{k}</dt>
                  <dd className="text-ink">{v}</dd>
                  {basis && <dd className="text-xs text-ink-faint">{basis}</dd>}
                </div>
              ))}
            </dl>
            {p.planFacts && (
              <div className="mt-5 rounded-none bg-paper p-4 text-sm">
                <p className="font-medium">{p.planFacts.label}</p>
                <p className="text-ink-soft">
                  {p.planFacts.rooms.map((r) => r.name + (r.area ? ` ${r.area} m²` : "")).join(" · ")}
                </p>
                {!p.planFacts.dimensioned && <p className="mt-1 text-xs text-amber">Схемата няма размери на помещенията.</p>}
              </div>
            )}
          </Section>

          <Section title="Оферти за този имот" aside={<span className="text-xs text-ink-faint">{offers.length} източника</span>}>
            <ul className="space-y-3">
              {offers.map((o) => (
                <li key={o.listingId} className="rounded-none border border-line p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{o.sourceName}</span>
                    {o.url && <a href={o.url} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-ink hover:underline">Оригинална обява ↗</a>}
                  </div>
                  <p className="mt-1">
                    Обявена цена: <b className={o.status === "removed" ? "line-through text-ink-faint" : ""}>{fmtEur(o.priceEur)}</b>
                    {o.priceChanged && (
                      <span className="ml-2 text-xs text-ink-soft">
                        (промяна от {fmtEur(o.priceChanged.from)} на {fmtDate(o.priceChanged.at)})
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-ink-faint">
                    {o.status === "removed" ? "Свалена от източника — това не означава, че имотът е продаден. " : ""}
                    Последна проверка: {fmtDate(o.lastCheckedAt)}
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-ink-faint">Обявената цена не е цена на сделка. Не знаем на каква цена би се сключила сделка.</p>
          </Section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:h-fit">
          <div className="card space-y-4 p-5">
            <h2 className="h-serif text-xl">Обмисляш сериозно този имот?</h2>
            <p className="text-sm text-ink-soft">
              Проверката сравнява обявата с плана, отделя потвърденото от непровереното и ти дава една ясна следваща стъпка. Плащаш само ако материалът е достатъчен.
            </p>
            <Link href={`/check/${p.id}`} className="btn-primary w-full">Провери преди капаро</Link>
            <p className="text-center text-xs text-ink-faint">Пилотна цена 19 € · без абонамент</p>
            <SaveButtons id={p.id} />
          </div>
          {active.length === 0 && (
            <p className="card p-4 text-sm text-amber">Няма активна оферта. Провери при продавача дали имотът все още се продава.</p>
          )}
          <details className="card p-5 text-sm">
            <summary className="cursor-pointer font-medium">Адвокат, оглед или сделка</summary>
            <p className="mt-2 text-ink-soft">Стъпки 3–5 от <a className="text-brand underline" href="/packages">пакетите</a>. Цена и срок получаваш преди старт — нищо не плащаш сега.</p>
            <ServiceRequestForm propertyId={p.id} />
          </details>
        </aside>
      </div>
    </div>
  );
}
