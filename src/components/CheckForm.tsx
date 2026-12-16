"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

const SUGGESTIONS = ["2 отделни спални", "Място за бюро", "Тераса", "Детска стая", "Отделна кухня", "Две бани"];

export function CheckForm(props: { propertyId: string; hasListingPlan: boolean; knownArea: number | null; knownCadastral: string | null }) {
  const router = useRouter();
  const [must, setMust] = useState<string[]>([]);
  const [nice, setNice] = useState<string[]>([]);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <form
      className="space-y-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const fd = new FormData(e.currentTarget);
        fd.set("propertyId", props.propertyId);
        fd.set("mustHave", JSON.stringify(must));
        fd.set("niceToHave", JSON.stringify(nice));
        const res = await fetch("/api/orders", { method: "POST", body: fd });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) { setError(body.error ?? "Нещо се обърка. Опитай отново."); setBusy(false); return; }
        router.push(`/orders/${body.orderId}`);
      }}
    >
      <section className="card space-y-4 p-5">
        <h2 className="font-medium">1. Какво ти трябва от този имот</h2>
        <div>
          <p className="label">Задължително</p>
          <div className="flex flex-wrap gap-2">
            {[...SUGGESTIONS, ...must.filter((m) => !SUGGESTIONS.includes(m))].map((s) => (
              <button type="button" key={s} onClick={() => toggle(must, setMust, s)} aria-pressed={must.includes(s)}
                className={`pill border px-3 py-1.5 text-sm ${must.includes(s) ? "border-brand bg-brand-soft text-brand-ink" : "border-line bg-surface text-ink-soft"}`}>
                {s}
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <input className="field" value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={80} placeholder="Добави свое изискване" />
            <button type="button" className="btn-secondary" onClick={() => { const c = custom.trim(); if (c && !must.includes(c)) setMust([...must, c]); setCustom(""); }}>Добави</button>
          </div>
        </div>
        <div>
          <p className="label">Желателно</p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.filter((s) => !must.includes(s)).map((s) => (
              <button type="button" key={s} onClick={() => toggle(nice, setNice, s)} aria-pressed={nice.includes(s)}
                className={`pill border px-3 py-1.5 text-sm ${nice.includes(s) ? "border-brand bg-brand-soft text-brand-ink" : "border-line bg-surface text-ink-soft"}`}>
                {s}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="label" htmlFor="notes">Как искаш да живееш тук? (по желание)</label>
          <textarea id="notes" name="notes" className="field" rows={3} maxLength={1200} placeholder="Напр. работим от вкъщи и двамата; бебе догодина." />
        </div>
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="font-medium">2. План, снимки и данни</h2>
        <p className="text-sm text-ink-soft">
          {props.hasListingPlan ? "Обявата има схема. Ако имаш оразмерен план, той прави доклада по-точен." : "Обявата няма план. Без план или схема не можем да изготвим полезен доклад."}
        </p>
        <div>
          <label className="label" htmlFor="plan">План или схема (JPG, PNG, WebP или PDF, до 10 MB)</label>
          <input id="plan" name="plan" type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" className="field" />
        </div>
        <div>
          <label className="label" htmlFor="photo">Снимки (по желание)</label>
          <input id="photo" name="photo" type="file" multiple accept="image/jpeg,image/png,image/webp" className="field" />
        </div>
        {props.knownArea === null && (
          <div>
            <label className="label" htmlFor="areaNet">Използваема площ (m²)</label>
            <input id="areaNet" name="areaNet" inputMode="decimal" className="field" placeholder="напр. 64.5" />
            <p className="hint mt-1">Обявата не я посочва. Можеш да я поискаш от продавача.</p>
          </div>
        )}
        <div>
          <label className="label" htmlFor="cadastralId">Кадастрален идентификатор (ако е наличен)</label>
          <input id="cadastralId" name="cadastralId" className="field" defaultValue={props.knownCadastral ?? ""} placeholder="напр. 68134.903.1001.1.12" />
        </div>
        <p className="rounded-none bg-amber-soft p-3 text-xs text-amber">
          Не качвай лична карта, ЕГН или пълен нотариален акт. За документи за собственост има отделна защитена проверка от адвокат.
        </p>
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="font-medium">3. Цел и бюджет</h2>
        <p className="text-sm text-ink-soft">Ако не знаеш — остави „Не знам“. Ще го отбележим като допускане, няма да гадаем.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <div><label className="label" htmlFor="purpose">Цел на покупката</label>
            <select id="purpose" name="purpose" className="field" defaultValue=""><option value="">Не знам</option><option value="home">За живеене</option><option value="investment">Инвестиция</option><option value="other">Друго</option></select></div>
          <div><label className="label" htmlFor="totalBudget">Общ бюджет, €</label>
            <input id="totalBudget" name="totalBudget" inputMode="numeric" className="field" placeholder="Не знам" /></div>
          <div><label className="label" htmlFor="renovation">Планиран ремонт</label>
            <select id="renovation" name="renovation" className="field" defaultValue=""><option value="">Не знам</option><option value="none">Без ремонт</option><option value="cosmetic">Козметичен</option><option value="partial">Частичен</option><option value="complete">Пълен</option><option value="new_finish">Довършване на ново строителство</option></select></div>
        </div>
        <div>
          <label className="label" htmlFor="architectQuestion">Въпрос към архитект (само за Premium, по желание)</label>
          <textarea id="architectQuestion" name="architectQuestion" className="field" rows={2} maxLength={600} placeholder="Напр. може ли проходната стая да получи отделен вход?" />
        </div>
      </section>

      {error && <p role="alert" className="rounded-none bg-amber-soft p-3 text-sm text-amber">{error}</p>}
      <button className="btn-primary w-full py-3" disabled={busy}>{busy ? "Проверяваме данните…" : "Запази и провери дали данните стигат"}</button>
      <p className="text-center text-xs text-ink-faint">Нищо не плащаш на тази стъпка. Анализът започва след плащане.</p>
    </form>
  );
}
