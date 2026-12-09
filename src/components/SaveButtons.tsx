"use client";
import { useEffect, useState } from "react";
import { getCompare, getSaved, MAX_COMPARE, onSavedChange, toggleCompare, toggleSaved } from "@/lib/saved";

export function SaveButtons({ id, compact }: { id: string; compact?: boolean }) {
  const [saved, setSaved] = useState(false);
  const [cmp, setCmp] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const upd = () => { setSaved(getSaved().includes(id)); setCmp(getCompare().includes(id)); };
    upd();
    return onSavedChange(upd);
  }, [id]);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn-secondary px-3 py-2" aria-pressed={saved} onClick={() => setSaved(toggleSaved(id))}>
        {saved ? "★ Запазен" : "☆ Запази"}
      </button>
      <button
        type="button"
        className="btn-secondary px-3 py-2"
        aria-pressed={cmp}
        onClick={() => {
          const r = toggleCompare(id);
          setMsg(r === "full" ? `Можеш да сравниш до ${MAX_COMPARE} имота. Махни един от „Запазени“.` : "");
        }}
      >
        {cmp ? "✓ В сравнение" : compact ? "Сравни" : "Добави за сравнение"}
      </button>
      {msg && <span role="status" className="text-xs text-amber">{msg}</span>}
    </div>
  );
}
