"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { DISTRICTS } from "@/lib/search";

const L = "mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-faint";

/** Home screen entry: paste a listing link, or go straight to manual entry. */
export function LinkStart() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [err, setErr] = useState("");
  return (
    <form className="border border-line bg-surface p-5 sm:p-6" data-testid="link-start" onSubmit={(e) => {
      e.preventDefault();
      try {
        const u = new URL(url.trim());
        if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
        router.push(`/analyze?url=${encodeURIComponent(u.toString())}`);
      } catch { setErr("Постави пълен линк, който започва с https://"); }
    }}>
      <label className={L} htmlFor="start-url">Линк към обява</label>
      <input id="start-url" type="url" inputMode="url" required className="field text-base" value={url} onChange={(e) => { setUrl(e.target.value); setErr(""); }} placeholder="https://…" />
      {err && <p role="alert" className="mt-2 text-sm text-amber">{err}</p>}
      <button className="btn-primary mt-3 w-full py-3">Подготви анализ</button>
      <a href="/analyze" className="mt-3 block text-center text-sm text-brand underline underline-offset-4">Въведи данните ръчно</a>
      <p className="mt-4 border-t border-line pt-3 text-center text-xs text-ink-soft">Доклади от 19 €. Анализът започва след плащане.</p>
    </form>
  );
}

/** Step 1: the buyer confirms or enters the basics. Nothing is fetched from other sites. */
export function AnalyzeForm({ url = "" }: { url?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <form className="grid gap-3 border border-line bg-surface p-5 sm:grid-cols-2 sm:p-6" data-testid="hero-analyze" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setErr("");
      const fd = Object.fromEntries(new FormData(e.currentTarget));
      const res = await fetch("/api/manual-properties", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(fd) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(data.error ?? "Грешка"); setBusy(false); return; }
      router.push(`/check/${data.id}`);
    }}>
      {url && <p className="bg-amber-soft p-3 text-sm text-amber sm:col-span-2" data-testid="link-note">Не четем автоматично този сайт — нямаме разрешение от него. Запазихме линка; въведи основните данни и на следващата стъпка добави описание, план и снимки.</p>}
      <div className="sm:col-span-2"><label className={L} htmlFor="a-url">Линк към обявата (по желание)</label>
        <input id="a-url" name="url" type="url" className="field" placeholder="https://…" defaultValue={url} /></div>
      <div><label className={L} htmlFor="a-district">Квартал</label>
        <select id="a-district" name="district" required className="field" defaultValue=""><option value="" disabled>избери</option>{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</select></div>
      <div><label className={L} htmlFor="a-price">Обявена цена, €</label>
        <input id="a-price" name="priceEur" required inputMode="numeric" className="field" /></div>
      <div><label className={L} htmlFor="a-area">Площ, m²</label>
        <input id="a-area" name="areaNet" inputMode="decimal" className="field" placeholder="не знам" /></div>
      <div><label className={L} htmlFor="a-areakind">Вид площ</label>
        <select id="a-areakind" name="areaKind" className="field" defaultValue="net"><option value="net">Използваема (без общи части)</option><option value="gross">Обща (с общи части)</option><option value="unknown">Не знам</option></select></div>
      <div><label className={L} htmlFor="a-floor">Етаж</label>
        <input id="a-floor" name="floor" inputMode="numeric" className="field" placeholder="не знам" /></div>
      <div><label className={L} htmlFor="a-cond">Състояние</label>
        <select id="a-cond" name="condition" className="field" defaultValue="неизвестно">{["неизвестно", "завършен", "обзаведен", "за ремонт", "акт 14", "акт 15", "акт 16"].map((c) => <option key={c} value={c}>{c === "неизвестно" ? "Не знам" : c}</option>)}</select></div>
      <div><label className={L} htmlFor="a-bed">Спални по обявата</label>
        <input id="a-bed" name="bedrooms" inputMode="numeric" className="field" placeholder="не знам" /></div>
      <div className="sm:col-span-2"><label className={L} htmlFor="a-text">Описание от обявата (по желание)</label>
        <textarea id="a-text" name="listingText" rows={3} maxLength={3000} className="field resize-none" placeholder="Постави текста. Четем го като данни — без ЕГН и лични документи." /></div>
      <p className="text-xs text-ink-faint sm:col-span-2">На следващата стъпка качваш план, снимки или PDF и казваш какво ти трябва. Дотук нищо не се анализира и нищо не се плаща.</p>
      {err && <p role="alert" className="text-sm text-amber sm:col-span-2">{err}</p>}
      <button className="btn-primary py-3 sm:col-span-2" disabled={busy}>{busy ? "Момент…" : "Продължи"}</button>
    </form>
  );
}
