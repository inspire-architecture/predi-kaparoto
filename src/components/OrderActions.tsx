"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

async function post(url: string, body?: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { ok: res.ok, data: await res.json().catch(() => ({})) };
}

export function PayButton({ orderId, label }: { orderId: string; label: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <div className="space-y-2">
      <button className="btn-primary w-full py-3" disabled={busy} onClick={async () => {
        setBusy(true);
        const r = await post(`/api/orders/${orderId}/checkout`);
        if (r.ok) window.location.href = r.data.url;
        else if (r.data.login) window.location.href = r.data.login;
        else { setErr(r.data.error ?? "Грешка"); setBusy(false); }
      }}>{busy ? "Пренасочване…" : label}</button>
      {err && <p role="alert" className="text-sm text-amber">{err}</p>}
    </div>
  );
}

export function RetryButton({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button className="btn-primary" disabled={busy} onClick={async () => {
      setBusy(true);
      await post(`/api/orders/${orderId}/retry`);
      router.refresh();
    }}>{busy ? "Стартирано…" : "Обработи отново (без ново плащане)"}</button>
  );
}

/** Polls while the analysis runs, then refreshes the server-rendered page. */
export function StatusPoller({ orderId, status }: { orderId: string; status: string }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(async () => {
      const r = await fetch(`/api/orders/${orderId}/status`).then((x) => x.json()).catch(() => null);
      if (r && r.status !== status) router.refresh();
    }, 2000);
    return () => clearInterval(t);
  }, [orderId, status, router]);
  return null;
}

export function MaterialsForm({ orderId, missing }: { orderId: string; missing: string[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setErr("");
      const fd = new FormData(e.currentTarget);
      const need = String(fd.get("need") ?? "").trim();
      fd.set("mustHave", JSON.stringify(need ? [need] : []));
      fd.delete("need");
      const res = await fetch(`/api/orders/${orderId}/materials`, { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setErr(data.error ?? "Грешка");
      setBusy(false);
      router.refresh();
    }}>
      {missing.includes("plan") && (
        <div><label className="label" htmlFor="m-plan">План или схема</label>
          <input id="m-plan" name="plan" type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" className="field" /></div>
      )}
      {missing.includes("area_net") && (
        <div><label className="label" htmlFor="m-area">Използваема площ (m²)</label>
          <input id="m-area" name="areaNet" inputMode="decimal" className="field" /></div>
      )}
      {missing.includes("needs") && (
        <div><label className="label" htmlFor="m-need">Едно конкретно изискване</label>
          <input id="m-need" name="need" className="field" maxLength={80} placeholder="напр. 2 отделни спални" /></div>
      )}
      {err && <p role="alert" className="text-sm text-amber">{err}</p>}
      <button className="btn-primary" disabled={busy}>{busy ? "Проверяваме…" : "Добави и провери отново"}</button>
    </form>
  );
}

export function ArchitectOffer({ orderId, initialQuestion }: { orderId: string; initialQuestion: string }) {
  const [q, setQ] = useState(initialQuestion);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const concrete = q.trim().length >= 10;
  return (
    <div className="space-y-3">
      <label className="label" htmlFor="arch-q">Конкретен въпрос към архитекта</label>
      <textarea id="arch-q" className="field" rows={3} maxLength={600} value={q} onChange={(e) => setQ(e.target.value)}
        placeholder="Напр. може ли проходната стая да получи отделен вход без промяна на носещи елементи?" />
      {concrete ? (
        <div className="rounded-none border border-brand/40 bg-brand-soft p-4">
          <p className="text-sm text-brand-ink">Архитект преглежда плана и доклада за този имот и отговаря на въпроса ти.</p>
          <p className="mt-2 text-sm"><b>+60 €</b> към доклада · <span className="text-ink-soft">общо 79 € за този имот</span></p>
          <button className="btn-primary mt-3" disabled={busy} onClick={async () => {
            setBusy(true); setErr("");
            const r = await post(`/api/orders/${orderId}/architect`, { question: q });
            if (r.ok) window.location.href = r.data.url; else if (r.data.login) window.location.href = r.data.login; else { setErr(r.data.error ?? "Грешка"); setBusy(false); }
          }}>{busy ? "Пренасочване…" : "Заяви преглед от архитект — 60 €"}</button>
        </div>
      ) : (
        <p className="hint">Предлагаме прегледа само когато има конкретен въпрос.</p>
      )}
      {err && <p role="alert" className="text-sm text-amber">{err}</p>}
    </div>
  );
}

export function SimulatedPayButton({ paymentId, orderId }: { paymentId: string; orderId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <div className="space-y-2">
      <button className="btn-primary w-full py-3" disabled={busy} onClick={async () => {
        setBusy(true);
        const r = await post("/api/dev/simulate-payment", { paymentId });
        if (r.ok) router.push(`/orders/${orderId}?paid=1`);
        else { setErr(r.data.error ?? "Грешка"); setBusy(false); }
      }}>Потвърди симулираното плащане</button>
      {err && <p role="alert" className="text-sm text-amber">{err}</p>}
    </div>
  );
}
