"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { getCompare, getSaved, MAX_COMPARE, onSavedChange, toggleCompare, toggleSaved } from "@/lib/saved";
import { DISTRICTS } from "@/lib/search";
import type { Property } from "@/lib/types";
import type { OfferView } from "@/lib/search";

type P = Property & { mine: boolean; offers: OfferView[] };
const eur = (n: number) => `${n.toLocaleString("bg-BG")} €`;

export function SavedView() {
  const [items, setItems] = useState<P[]>([]);
  const [compare, setCompare] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const ids = getSaved();
    setCompare(getCompare());
    if (!ids.length) { setItems([]); setLoaded(true); return; }
    const r = await fetch(`/api/properties?ids=${ids.join(",")}`).then((x) => x.json());
    setItems(ids.map((id) => r.properties.find((p: P) => p.id === id)).filter(Boolean));
    setLoaded(true);
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); const off = onSavedChange(load); return () => { clearTimeout(t); off(); }; }, [load]);

  const cmp = items.filter((p) => compare.includes(p.id));
  return (
    <div className="space-y-8">
      <div>
        <h1 className="h-serif text-3xl">Запазени и сравнение</h1>
        <p className="mt-1 text-ink-soft">Запазените имоти стоят само в този браузър. Избери до {MAX_COMPARE} за сравнение — удобно е да ги разгледате заедно с партньора си.</p>
      </div>

      {cmp.length > 0 && (
        <section className="card overflow-x-auto p-4 sm:p-6" aria-label="Сравнение">
          <h2 className="h-serif mb-4 text-xl">Сравнение ({cmp.length}/{MAX_COMPARE})</h2>
          <table className="w-full min-w-[560px] border-collapse text-sm" data-testid="compare-table">
            <thead>
              <tr>
                <th className="w-36 text-left font-normal text-ink-faint"></th>
                {cmp.map((p) => (
                  <th key={p.id} className="px-3 pb-3 text-left align-top font-medium">
                    <Link href={`/property/${p.id}`} className="hover:text-brand-ink">{p.title}</Link>
                    {p.demo && <span className="ml-2 pill bg-amber-soft text-amber">ДЕМО</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                ["Квартал", (p: P) => p.district],
                ["Обявена цена", (p: P) => {
                  const a = p.offers.filter((o) => o.status === "active").map((o) => o.priceEur);
                  return a.length ? (Math.min(...a) === Math.max(...a) ? eur(a[0]) : `${eur(Math.min(...a))} – ${eur(Math.max(...a))}`) : "няма активна оферта";
                }],
                ["Оферти", (p: P) => `${p.offers.length}`],
                ["Използваема площ", (p: P) => (p.areaNet !== null ? `${p.areaNet} m²` : "не е посочена")],
                ["€ / m² (обявена)", (p: P) => {
                  const a = p.offers.filter((o) => o.status === "active").map((o) => o.priceEur);
                  return a.length && p.areaNet ? `~${Math.round(Math.min(...a) / p.areaNet).toLocaleString("bg-BG")} €` : "—";
                }],
                ["Отделни спални", (p: P) => (p.bedrooms === null ? "не е потвърдено" : `${p.bedrooms}${p.bedroomsBasis === "listing_text" ? " (по текста, без план)" : ""}`)],
                ["Етаж", (p: P) => (p.floor !== null ? `${p.floor}${p.totalFloors ? `/${p.totalFloors}` : ""}` : "—")],
                ["Състояние", (p: P) => p.condition],
                ["Метро", (p: P) => (p.metro ? `~${p.metro.distanceM} м, ${p.metro.station}` : "няма достоверни данни")],
                ["План", (p: P) => (p.hasPlan ? "има" : "няма")],
              ].map(([label, fn]) => (
                <tr key={label as string} className="border-t border-line">
                  <td className="py-2 pr-3 text-ink-faint">{label as string}</td>
                  {cmp.map((p) => <td key={p.id} className="px-3 py-2">{(fn as (p: P) => string)(p)}</td>)}
                </tr>
              ))}
              <tr className="border-t border-line">
                <td />
                {cmp.map((p) => (
                  <td key={p.id} className="px-3 pt-3">
                    <Link href={`/check/${p.id}`} className="btn-primary px-3 py-2 text-xs">Провери преди капаро</Link>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="h-serif text-xl">Запазени ({items.length})</h2>
        {loaded && items.length === 0 && (
          <p className="card p-5 text-sm text-ink-soft">Още няма запазени имоти. <Link href="/" className="text-brand-ink underline">Към търсенето</Link></p>
        )}
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map((p) => (
            <li key={p.id} className="card flex flex-col gap-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <Link href={`/property/${p.id}`} className="font-medium hover:text-brand-ink">{p.title}</Link>
                  <p className="text-sm text-ink-soft">{p.district}{p.mine ? " · добавен от теб" : ""}</p>
                </div>
                {p.demo && <span className="pill bg-amber-soft text-amber">ДЕМО</span>}
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="btn-secondary px-3 py-1.5 text-xs" aria-pressed={compare.includes(p.id)} onClick={() => {
                  if (toggleCompare(p.id) === "full") alert(`Можеш да сравниш до ${MAX_COMPARE} имота.`);
                }}>{compare.includes(p.id) ? "✓ В сравнение" : "Сравни"}</button>
                <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => toggleSaved(p.id)}>Премахни</button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <ExternalLinkForm onAdded={(id) => { toggleSaved(id); }} />
    </div>
  );
}

function ExternalLinkForm({ onAdded }: { onAdded: (id: string) => void }) {
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="h-serif text-xl">Добави имот по линк</h2>
      <p className="mt-1 text-sm text-ink-soft">
        Намерил си имот другаде? Не четем автоматично чужди сайтове без разрешение от тях, затова въведи основните данни. План можеш да качиш при проверката.
      </p>
      <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setErr(""); setMsg("");
        const fd = Object.fromEntries(new FormData(e.currentTarget));
        const res = await fetch("/api/manual-properties", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(fd) });
        const data = await res.json().catch(() => ({}));
        setBusy(false);
        if (!res.ok) { setErr(data.error ?? "Грешка"); return; }
        setMsg(data.message);
        (e.target as HTMLFormElement).reset();
        onAdded(data.id);
      }}>
        <div className="sm:col-span-2"><label className="label" htmlFor="x-url">Линк към обявата</label>
          <input id="x-url" name="url" type="url" required className="field" placeholder="https://…" /></div>
        <div><label className="label" htmlFor="x-district">Квартал</label>
          <select id="x-district" name="district" required className="field" defaultValue=""><option value="" disabled>избери</option>{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</select></div>
        <div><label className="label" htmlFor="x-price">Обявена цена (€)</label>
          <input id="x-price" name="priceEur" required inputMode="numeric" className="field" /></div>
        <div><label className="label" htmlFor="x-area">Използваема площ (m²)</label>
          <input id="x-area" name="areaNet" inputMode="decimal" className="field" placeholder="ако е посочена" /></div>
        <div><label className="label" htmlFor="x-bed">Спални по обявата</label>
          <input id="x-bed" name="bedrooms" inputMode="numeric" className="field" placeholder="ако е посочено" /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="x-title">Кратко заглавие (по желание)</label>
          <input id="x-title" name="title" maxLength={120} className="field" /></div>
        {err && <p role="alert" className="text-sm text-amber sm:col-span-2">{err}</p>}
        {msg && <p role="status" className="rounded-none bg-brand-soft p-3 text-sm text-brand-ink sm:col-span-2">{msg}</p>}
        <button className="btn-primary sm:col-span-2" disabled={busy}>Добави към запазените</button>
      </form>
    </section>
  );
}
