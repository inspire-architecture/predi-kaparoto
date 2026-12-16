"use client";
import { useState } from "react";

export function DeleteAccountButton() {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!ask) return <button className="btn-ghost underline" onClick={() => setAsk(true)}>Изтрий профила ми</button>;
  return (
    <div className="w-full bg-amber-soft p-3 text-sm text-amber">
      <p>Достъпът ти се затваря веднага, а данните и файловете се изтриват от наш човек. Записите за плащания се пазят за срока, който законът изисква.</p>
      <div className="mt-2 flex gap-3">
        <button className="btn-dark" disabled={busy} onClick={async () => { setBusy(true); await fetch("/api/account/delete", { method: "POST" }); window.location.assign("/"); }}>Да, изтрий</button>
        <button className="btn-ghost" onClick={() => setAsk(false)}>Отказ</button>
      </div>
    </div>
  );
}

export function ReviewForm({ id, opinion, status }: { id: string; opinion: string; status: string }) {
  const [text, setText] = useState(opinion);
  const [minutes, setMinutes] = useState("");
  const [msg, setMsg] = useState("");
  const send = async (action: "save" | "approve") => {
    const res = await fetch(`/api/expert/reviews/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, opinion: text, minutes: Number(minutes) || undefined }) });
    const d = await res.json().catch(() => ({}));
    if (res.ok && action === "approve") window.location.reload();
    else setMsg(res.ok ? "Запазено." : d.error ?? "Грешка");
  };
  if (status === "approved") return <p className="whitespace-pre-line text-sm text-ink-soft">{opinion}</p>;
  return (
    <div className="space-y-3">
      <textarea className="field" rows={8} maxLength={6000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Писмено становище. Само това, което се вижда в материалите; без предположения за конструкция, собственост или скрити дефекти." aria-label="Становище" />
      <div className="flex flex-wrap items-center gap-3">
        <input className="field w-40" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="Минути труд" aria-label="Минути труд" />
        <button className="btn-secondary" onClick={() => send("save")}>Запази чернова</button>
        <button className="btn-primary" onClick={() => send("approve")}>Одобри и публикувай</button>
        {msg && <span role="status" className="text-sm text-ink-soft">{msg}</span>}
      </div>
    </div>
  );
}
