"use client";
// Saved and compared properties live in the browser: no registration needed.
const SAVED = "pk_saved";
const COMPARE = "pk_compare";
export const MAX_COMPARE = 3;

const read = (k: string): string[] => {
  try { return JSON.parse(localStorage.getItem(k) || "[]"); } catch { return []; }
};
const write = (k: string, v: string[]) => {
  localStorage.setItem(k, JSON.stringify(v));
  window.dispatchEvent(new Event("pk-saved-change"));
};

export const getSaved = () => read(SAVED);
export const getCompare = () => read(COMPARE);
export function toggleSaved(id: string): boolean {
  const s = read(SAVED);
  if (s.includes(id)) { write(SAVED, s.filter((x) => x !== id)); write(COMPARE, read(COMPARE).filter((x) => x !== id)); return false; }
  write(SAVED, [id, ...s]);
  fetch("/api/analytics", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "property_saved" }) }).catch(() => {});
  return true;
}
export function toggleCompare(id: string): "added" | "removed" | "full" {
  const c = read(COMPARE);
  if (c.includes(id)) { write(COMPARE, c.filter((x) => x !== id)); return "removed"; }
  if (c.length >= MAX_COMPARE) return "full";
  if (!read(SAVED).includes(id)) toggleSaved(id);
  write(COMPARE, [...c, id]);
  return "added";
}
export function onSavedChange(cb: () => void) {
  window.addEventListener("pk-saved-change", cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener("pk-saved-change", cb); window.removeEventListener("storage", cb); };
}
