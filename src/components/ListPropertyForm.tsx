"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { DISTRICTS } from "@/lib/search";

const L = "mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-faint";

export function ListPropertyForm() {
  const router = useRouter();
  const [role, setRole] = useState<"owner" | "agency">("owner");
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [err, setErr] = useState("");
  if (state === "done") {
    return (
      <div role="status" className="border border-brand/45 bg-brand-soft p-5 text-brand-ink" data-testid="submission-done">
        <p className="font-semibold">Обявата е изпратена за преглед.</p>
        <p className="mt-1 text-sm">Ще се появи в търсенето след проверка на данните. Статусът е по-долу на тази страница.</p>
        <button className="btn-secondary mt-4" onClick={() => { setState("idle"); router.refresh(); }}>Добави още един имот</button>
      </div>
    );
  }
  return (
    <form
      className="space-y-5"
      data-testid="list-property-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setState("sending"); setErr("");
        const fd = new FormData(e.currentTarget);
        const body = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]));
        const res = await fetch("/api/submissions", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...body, role, rightsDeclared: fd.get("rightsDeclared") === "on" }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401 && data.login) { router.push(data.login); return; }
        if (!res.ok) { setErr(data.error ?? "Грешка"); setState("idle"); return; }
        setState("done");
        router.refresh();
      }}
    >
      <fieldset>
        <legend className={L}>Подаваш като</legend>
        <div className="grid grid-cols-2 border border-line">
          {(["owner", "agency"] as const).map((r) => (
            <button key={r} type="button" onClick={() => setRole(r)} aria-pressed={role === r}
              className={`px-4 py-3 text-sm font-semibold ${role === r ? "bg-brand text-white" : "bg-surface text-ink-soft hover:text-ink"}`}>
              {r === "owner" ? "Собственик" : "Агенция"}
            </button>
          ))}
        </div>
      </fieldset>
      {role === "agency" && (
        <div><label className={L} htmlFor="lp-agency">Име на агенцията</label><input id="lp-agency" name="agencyName" className="field" required maxLength={120} /></div>
      )}
      <div><label className={L} htmlFor="lp-title">Заглавие</label>
        <input id="lp-title" name="title" className="field" required minLength={5} maxLength={120} placeholder="Двустаен апартамент, тухла, южно изложение" /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className={L} htmlFor="lp-district">Квартал</label>
          <select id="lp-district" name="district" className="field" required defaultValue=""><option value="" disabled>избери</option>{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</select></div>
        <div><label className={L} htmlFor="lp-price">Цена, €</label><input id="lp-price" name="priceEur" type="number" inputMode="numeric" min={10000} max={5000000} required className="field" /></div>
        <div><label className={L} htmlFor="lp-net">Използваема площ, м²</label><input id="lp-net" name="areaNet" type="number" step="0.1" min={10} max={1000} className="field" /></div>
        <div><label className={L} htmlFor="lp-gross">Обща площ с ид. части, м²</label><input id="lp-gross" name="areaGross" type="number" step="0.1" min={10} max={1200} className="field" /></div>
        <div><label className={L} htmlFor="lp-bed">Отделни спални</label><input id="lp-bed" name="bedrooms" type="number" min={0} max={10} className="field" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={L} htmlFor="lp-floor">Етаж</label><input id="lp-floor" name="floor" type="number" min={-2} max={60} className="field" /></div>
          <div><label className={L} htmlFor="lp-floors">От общо</label><input id="lp-floors" name="totalFloors" type="number" min={1} max={60} className="field" /></div>
        </div>
        <div><label className={L} htmlFor="lp-con">Конструкция</label>
          <select id="lp-con" name="construction" className="field" defaultValue="неизвестно">{["тухла", "панел", "ЕПК", "пълзящ кофраж", "неизвестно"].map((x) => <option key={x}>{x}</option>)}</select></div>
        <div><label className={L} htmlFor="lp-cond">Етап / състояние</label>
          <select id="lp-cond" name="condition" className="field" defaultValue="неизвестно">{["завършен", "акт 14", "акт 15", "акт 16", "за ремонт", "обзаведен", "неизвестно"].map((x) => <option key={x}>{x}</option>)}</select></div>
        <div><label className={L} htmlFor="lp-year">Година на строеж</label><input id="lp-year" name="yearBuilt" type="number" min={1850} max={2035} className="field" /></div>
        <div><label className={L} htmlFor="lp-cad">Кадастрален идентификатор</label><input id="lp-cad" name="cadastralId" className="field" placeholder="68134.903.1001.1.12" /></div>
      </div>
      <div><label className={L} htmlFor="lp-url">Линк към твоя обява (по желание)</label><input id="lp-url" name="url" type="url" className="field" placeholder="https://" /></div>
      <div><label className={L} htmlFor="lp-desc">Описание</label>
        <textarea id="lp-desc" name="description" rows={5} required minLength={30} maxLength={2000} className="field"
          placeholder="Разпределение, изложение, състояние, паркиране. Без ЕГН, лични документи и телефони." /></div>
      <label className="flex items-start gap-3 text-sm text-ink-soft">
        <input type="checkbox" name="rightsDeclared" required className="mt-1 h-4 w-4 accent-[var(--color-brand)]" />
        <span>Декларирам, че съм собственик или имам писмено съгласие от собственика да публикувам тези данни, и че те са верни.</span>
      </label>
      {err && <p role="alert" className="bg-amber-soft p-3 text-sm text-amber">{err}</p>}
      <button className="btn-primary w-full sm:w-auto" disabled={state === "sending"}>{state === "sending" ? "Изпращане…" : "Изпрати за преглед"}</button>
    </form>
  );
}
