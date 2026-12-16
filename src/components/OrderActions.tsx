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

export interface PackageOption { id: string; name: string; price: string; summary: string; includes: string[]; available: boolean; note?: string }

/** Step 3–4: pick one package and pay. The server decides the price; only the package name is sent. */
export function PackagePicker({ orderId, options, mode }: { orderId: string; options: PackageOption[]; mode: string }) {
  const [sel, setSel] = useState(options.find((o) => o.available)?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const cur = options.find((o) => o.id === sel);
  return (
    <div className="space-y-4" data-testid="packages">
      <div className="grid gap-3 md:grid-cols-3">
        {options.map((o) => (
          <button key={o.id} type="button" disabled={!o.available} aria-pressed={sel === o.id} onClick={() => setSel(o.id)} data-testid={`pkg-${o.id}`}
            className={`flex flex-col p-5 text-left ${sel === o.id ? "border-2 border-brand bg-surface" : "border border-line bg-surface"} ${o.available ? "" : "opacity-60"}`}>
            <span className="text-sm font-semibold text-brand">{o.name}</span>
            <span className="numeral mt-2 text-4xl leading-none">{o.price}</span>
            <span className="mt-3 text-sm text-ink-soft">{o.summary}</span>
            <ul className="mt-3 space-y-1 text-xs text-ink-soft">{o.includes.map((x) => <li key={x}>✓ {x}</li>)}</ul>
            {o.note && <span className={`mt-3 text-xs ${o.available ? "text-ink-faint" : "text-amber"}`}>{o.note}</span>}
          </button>
        ))}
      </div>
      <button className="btn-primary w-full py-3" disabled={busy || !cur} onClick={async () => {
        setBusy(true); setErr("");
        const r = await post(`/api/orders/${orderId}/checkout`, { package: sel });
        if (r.ok) window.location.href = r.data.url;
        else if (r.data.login) window.location.href = r.data.login;
        else { setErr(r.data.error ?? "Грешка"); setBusy(false); }
      }}>{busy ? "Пренасочване…" : cur ? `Плати ${cur.price} и стартирай анализа` : "Избери пакет"}</button>
      {err && <p role="alert" className="text-sm text-amber">{err}</p>}
      <p className="text-center text-xs text-ink-faint">Еднократно плащане за един имот · без абонамент · {mode}</p>
    </div>
  );
}

/** Per-channel marketing consent, changed by the signed-in user for themselves only. */
export function ConsentSettings({ email, sms, phone }: { email: boolean; sms: boolean; phone: string }) {
  const router = useRouter();
  const [e, setE] = useState(email);
  const [s, setS] = useState(sms);
  const [p, setP] = useState(phone);
  const [msg, setMsg] = useState("");
  return (
    <form className="space-y-3 text-sm" data-testid="consent-settings" onSubmit={async (ev) => {
      ev.preventDefault();
      const r = await post("/api/account/consent", { email: e, sms: s, phone: p });
      setMsg(r.ok ? "Запазено." : r.data.error ?? "Грешка");
      if (r.ok) router.refresh();
    }}>
      <label className="flex items-start gap-3"><input type="checkbox" checked={e} onChange={(x) => setE(x.target.checked)} className="mt-1 h-4 w-4 accent-[var(--color-brand)]" /><span>Искам да получавам оферти по имейл</span></label>
      <label className="flex items-start gap-3"><input type="checkbox" checked={s} onChange={(x) => setS(x.target.checked)} className="mt-1 h-4 w-4 accent-[var(--color-brand)]" /><span>Искам да получавам оферти по SMS</span></label>
      {s && <input type="tel" className="field" value={p} onChange={(x) => setP(x.target.value)} placeholder="Телефон, +359…" aria-label="Телефон" />}
      <div className="flex items-center gap-3"><button className="btn-secondary">Запази</button>{msg && <span role="status" className="text-ink-soft">{msg}</span>}</div>
    </form>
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
