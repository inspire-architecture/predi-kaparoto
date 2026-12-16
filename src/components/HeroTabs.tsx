"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { DISTRICTS } from "@/lib/search";
import { parseNaturalQuery } from "@/lib/nlSearch";

const L = "mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-faint";
const EXAMPLE = "Търся тристаен апартамент в Лозенец до 250 000 евро, с две спални, гараж и парк наблизо.";

/** The single central entry point: search in plain words, or start the analysis of one property. */
export function HeroTabs({ initial = "search" }: { initial?: "search" | "analyze" }) {
  const router = useRouter();
  const [tab, setTab] = useState<"search" | "analyze">(initial);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  return (
    <div className="border border-line bg-surface" id="start">
      <div className="grid grid-cols-2 border-b border-line" role="tablist">
        {([["search", "Търся имот"], ["analyze", "Искам да анализирам имот"]] as const).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setErr(""); }}
            className={`px-4 py-3.5 text-sm font-semibold ${tab === k ? "bg-brand text-white" : "text-ink-soft hover:text-ink"}`}>{label}</button>
        ))}
      </div>

      {tab === "search" ? (
        <form className="space-y-3 p-5 sm:p-6" data-testid="hero-search" onSubmit={(e) => {
          e.preventDefault();
          const parsed = parseNaturalQuery(q);
          const u = new URLSearchParams({ go: "1" });
          for (const [k, v] of Object.entries(parsed.params)) (Array.isArray(v) ? v : [v]).forEach((x) => u.append(k, x));
          if (q.trim()) u.set("q", q.trim().slice(0, 500));
          router.push(`/?${u.toString()}#search`);
        }}>
          <label className={L} htmlFor="hero-q">Опиши с думи какво търсиш</label>
          <textarea id="hero-q" rows={3} maxLength={500} className="field resize-none text-base" value={q} onChange={(e) => setQ(e.target.value)} placeholder={EXAMPLE} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="button" className="text-xs text-ink-faint underline underline-offset-2" onClick={() => setQ(EXAMPLE)}>Попълни примера</button>
            <button className="btn-primary px-8">↘ Търси</button>
          </div>
        </form>
      ) : (
        <form className="grid gap-3 p-5 sm:grid-cols-2 sm:p-6" data-testid="hero-analyze" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true); setErr("");
          const fd = Object.fromEntries(new FormData(e.currentTarget));
          const res = await fetch("/api/manual-properties", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(fd) });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) { setErr(data.error ?? "Грешка"); setBusy(false); return; }
          router.push(`/check/${data.id}`);
        }}>
          <div className="sm:col-span-2"><label className={L} htmlFor="a-url">Линк към обявата (по желание)</label>
            <input id="a-url" name="url" type="url" className="field" placeholder="https://…" /></div>
          <div><label className={L} htmlFor="a-district">Квартал</label>
            <select id="a-district" name="district" required className="field" defaultValue=""><option value="" disabled>избери</option>{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</select></div>
          <div><label className={L} htmlFor="a-price">Обявена цена, €</label>
            <input id="a-price" name="priceEur" required inputMode="numeric" className="field" /></div>
          <div><label className={L} htmlFor="a-area">Използваема площ, m²</label>
            <input id="a-area" name="areaNet" inputMode="decimal" className="field" placeholder="ако е посочена" /></div>
          <div><label className={L} htmlFor="a-bed">Спални по обявата</label>
            <input id="a-bed" name="bedrooms" inputMode="numeric" className="field" placeholder="ако е посочено" /></div>
          <div className="sm:col-span-2"><label className={L} htmlFor="a-text">Текст от обявата (по желание)</label>
            <textarea id="a-text" name="listingText" rows={3} maxLength={3000} className="field resize-none" placeholder="Постави описанието. Четем го като данни — без ЕГН и лични документи." /></div>
          <p className="text-xs text-ink-faint sm:col-span-2">На следващата стъпка качваш план, снимки, PDF документи или скрийншоти от обявата. Не четем автоматично чужди сайтове без разрешение — затова въвеждаш основните данни сам.</p>
          {err && <p role="alert" className="text-sm text-amber sm:col-span-2">{err}</p>}
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <button className="btn-primary px-8" disabled={busy}>{busy ? "Момент…" : "Анализирай имота"}</button>
            <a href="/sample-report" className="btn-secondary">Виж примерен анализ</a>
          </div>
        </form>
      )}
    </div>
  );
}
