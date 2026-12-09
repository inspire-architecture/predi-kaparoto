"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function ImportForm({ sources }: { sources: { id: string; name: string; enabled: boolean }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState("");
  return (
    <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      const r = await fetch("/api/admin/import", { method: "POST", body: new FormData(e.currentTarget) });
      const d = await r.json().catch(() => ({}));
      setRes(r.ok ? `Нови ${d.created}, обновени ${d.updated}, без промяна ${d.unchanged}, свалени ${d.removed}, грешки ${d.errors.length}` : d.error ?? "Грешка");
      setBusy(false);
      router.refresh();
    }}>
      <select name="sourceId" className="field">
        {sources.map((s) => <option key={s.id} value={s.id}>{s.name}{s.enabled ? "" : " — изключен"}</option>)}
      </select>
      <input name="file" type="file" accept=".csv,.xml,text/csv,application/xml,text/xml" required className="field" />
      <button className="btn-primary" disabled={busy}>Импортирай</button>
      <label className="flex items-center gap-2 text-sm text-ink-soft sm:col-span-3"><input type="checkbox" name="fullFeed" defaultChecked className="accent-sage" /> Пълен импорт (липсващите обяви на този източник стават „свалени“)</label>
      {res && <p role="status" className="text-sm sm:col-span-3">{res}</p>}
    </form>
  );
}
