"use client";
import { useState } from "react";
import { PACKAGES, type PackageId } from "@/lib/packages";

const L = "mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-faint";

/**
 * Request a step of the ladder. Nothing is paid here: we confirm price and time first.
 * With `only` the step is fixed (the packages page); otherwise the buyer picks one.
 */
export function ServiceRequestForm({ propertyId, only, choices = ["pre_deposit", "onsite", "deal"] }: { propertyId?: string; only?: PackageId; choices?: PackageId[] }) {
  const [type, setType] = useState<PackageId>(only ?? choices[0]);
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [err, setErr] = useState("");
  const step = PACKAGES.find((p) => p.id === type)!;
  const uid = `${only ?? "any"}-${propertyId ?? "x"}`;
  if (state === "done") {
    return <p role="status" className="mt-3 bg-brand-soft p-3 text-sm text-brand-ink">Заявката е приета. Ще получиш цена и срок по имейл, преди да започнем. Нищо не плащаш сега.</p>;
  }
  return (
    <form
      className="mt-3 space-y-3"
      data-testid={`request-${only ?? "property"}`}
      onSubmit={async (e) => {
        e.preventDefault();
        setState("sending");
        const fd = new FormData(e.currentTarget);
        const res = await fetch("/api/service-requests", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            propertyId, type, note: fd.get("note"), email: fd.get("email"),
            areaM2: fd.get("areaM2") ?? undefined, hasPreliminaryContract: fd.get("contract") === "on",
          }),
        });
        if (res.ok) setState("done");
        else { setState("error"); setErr((await res.json().catch(() => ({}))).error ?? "Грешка"); }
      }}
    >
      {!only && (
        <select className="field" value={type} onChange={(e) => setType(e.target.value as PackageId)} aria-label="Услуга">
          {choices.map((c) => { const p = PACKAGES.find((x) => x.id === c)!; return <option key={c} value={c}>{p.title} — {p.priceLabel}</option>; })}
        </select>
      )}
      {step.partnerFee && <p className="text-xs text-ink-faint">{step.partnerFee}. Не взимаме процент от хонорара му.</p>}
      {step.needsArea && (
        <div><label className={L} htmlFor={`area-${uid}`}>Площ на жилището, м²</label>
          <input id={`area-${uid}`} name="areaM2" type="number" min={10} max={1000} step="0.1" required className="field" /></div>
      )}
      <div><label className={L} htmlFor={`note-${uid}`}>{step.needsProperty && !propertyId ? "Линк към обявата и какво те притеснява" : "Какво искаш да разбереш?"}</label>
        <textarea id={`note-${uid}`} name="note" className="field" rows={3} maxLength={600} required={step.needsProperty && !propertyId} placeholder="Не пиши ЕГН или данни от лични документи." /></div>
      {step.needsContract && (
        <label className="flex items-start gap-3 text-sm text-ink-soft">
          <input type="checkbox" name="contract" required className="mt-1 h-4 w-4 accent-[var(--color-brand)]" />
          <span>Имам подписан предварителен договор или вече съм собственик.</span>
        </label>
      )}
      <div><label className={L} htmlFor={`email-${uid}`}>Имейл за цена и срок</label>
        <input id={`email-${uid}`} name="email" type="email" required className="field" /></div>
      {state === "error" && <p role="alert" className="text-xs text-amber">{err}</p>}
      <button className="btn-secondary w-full" disabled={state === "sending"}>Изпрати заявка — без плащане сега</button>
    </form>
  );
}
