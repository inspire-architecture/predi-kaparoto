"use client";
import { useEffect, useState } from "react";
import { getSaved, onSavedChange } from "@/lib/saved";

export function SavedCount() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const upd = () => setN(getSaved().length);
    upd();
    return onSavedChange(upd);
  }, []);
  if (!n) return null;
  return <span className="ml-1 rounded-full bg-brand-soft px-1.5 text-xs text-brand-ink">{n}</span>;
}
