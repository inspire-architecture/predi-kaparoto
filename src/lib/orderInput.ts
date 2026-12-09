import "server-only";
import { findForbiddenPersonalData, normalizeCadastralId, suspiciousFileName } from "./pii";
import { MAX_FILE_BYTES, MAX_FILES, sanitizeName, savePrivateFile, sniffMime, kindFromField } from "./uploads";
import { newId } from "./session";
import type { StoredFile } from "./types";

export class InputError extends Error {}

const list = (v: FormDataEntryValue | null): string[] => {
  if (typeof v !== "string" || !v) return [];
  try {
    const arr = JSON.parse(v);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string").map((x) => x.trim().slice(0, 80)).filter(Boolean).slice(0, 12) : [];
  } catch { return []; }
};
const text = (v: FormDataEntryValue | null, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function parseNeeds(fd: FormData) {
  const needs = {
    mustHave: list(fd.get("mustHave")),
    niceToHave: list(fd.get("niceToHave")),
    notes: text(fd.get("notes"), 1200),
    architectQuestion: text(fd.get("architectQuestion"), 600),
  };
  const pii = findForbiddenPersonalData([...needs.mustHave, ...needs.niceToHave, needs.notes, needs.architectQuestion].join("\n"));
  if (pii) throw new InputError(pii);
  return needs;
}

export function parseCadastral(fd: FormData) {
  const raw = text(fd.get("cadastralId"), 40);
  if (!raw) return null;
  const c = normalizeCadastralId(raw);
  if (!c) throw new InputError("Кадастралният идентификатор трябва да е във вида 68134.903.1001.1.12");
  return c;
}

export function parseArea(fd: FormData) {
  const raw = text(fd.get("areaNet"), 10).replace(",", ".");
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 10 || n > 1000) throw new InputError("Използваемата площ трябва да е между 10 и 1000 m²");
  return Math.round(n * 10) / 10;
}

/** Validate every file before storing any of them. */
export async function collectFiles(fd: FormData, existingCount: number) {
  const items: { field: string; file: File }[] = [];
  for (const field of ["plan", "photo"]) {
    for (const v of fd.getAll(field)) if (v instanceof File && v.size > 0) items.push({ field, file: v });
  }
  if (items.length + existingCount > MAX_FILES) throw new InputError(`Най-много ${MAX_FILES} файла общо.`);
  const checked: { field: string; name: string; mime: NonNullable<ReturnType<typeof sniffMime>>; buf: Uint8Array }[] = [];
  for (const { field, file } of items) {
    if (file.size > MAX_FILE_BYTES) throw new InputError(`Файлът „${sanitizeName(file.name)}“ е над 10 MB.`);
    if (suspiciousFileName(file.name)) throw new InputError("Изглежда, че качваш личен документ (нотариален акт, лична карта). Не го качвай тук — използвай проверката от адвокат.");
    const buf = new Uint8Array(await file.arrayBuffer());
    const mime = sniffMime(buf);
    if (!mime) throw new InputError(`Файлът „${sanitizeName(file.name)}“ не е JPG, PNG, WebP или PDF.`);
    if (field === "photo" && mime === "application/pdf") throw new InputError("Снимките трябва да са изображения (JPG, PNG, WebP).");
    checked.push({ field, name: sanitizeName(file.name), mime, buf });
  }
  return async (ownerId: string, orderId: string): Promise<StoredFile[]> => {
    const out: StoredFile[] = [];
    for (const c of checked) {
      const id = newId("fil");
      const storagePath = await savePrivateFile(ownerId, id, c.mime, c.buf);
      out.push({ id, ownerId, orderId, kind: kindFromField(c.field), originalName: c.name, mime: c.mime, size: c.buf.length, storagePath, createdAt: new Date().toISOString() });
    }
    return out;
  };
}
