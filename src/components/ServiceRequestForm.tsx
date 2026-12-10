"use client";
import { useState } from "react";

export function ServiceRequestForm({ propertyId }: { propertyId: string }) {
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [err, setErr] = useState("");
  return state === "done" ? (
    <p role="status" className="mt-3 rounded-none bg-brand-soft p-3 text-brand-ink">Заявката е приета. Ще получиш цена и срок по имейл, преди да започнем.</p>
  ) : (
    <form
      className="mt-3 space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setState("sending");
        const fd = new FormData(e.currentTarget);
        const res = await fetch("/api/service-requests", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ propertyId, type: fd.get("type"), note: fd.get("note"), email: fd.get("email") }),
        });
        if (res.ok) setState("done");
        else { setState("error"); setErr((await res.json().catch(() => ({}))).error ?? "Грешка"); }
      }}
    >
      <select name="type" className="field" defaultValue="lawyer">
        <option value="lawyer">Проверка от адвокат (собственост и тежести)</option>
        <option value="onsite">Оглед на място</option>
      </select>
      <textarea name="note" className="field" rows={3} maxLength={600} placeholder="Какво искаш да бъде проверено? Не пиши ЕГН или лични документи." />
      <input name="email" type="email" required className="field" placeholder="Имейл за оферта" />
      {state === "error" && <p className="text-xs text-amber">{err}</p>}
      <button className="btn-secondary w-full" disabled={state === "sending"}>Изпрати заявка</button>
    </form>
  );
}
