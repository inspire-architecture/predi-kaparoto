import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config";
import type { FileKind } from "./types";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_FILES = 8;

type Sniffed = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

/** Validate by content (magic bytes), not by the browser-supplied type or extension. */
export function sniffMime(buf: Uint8Array): Sniffed | null {
  const b = buf;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  if (b.length >= 5 && String.fromCharCode(...b.slice(0, 5)) === "%PDF-") return "application/pdf";
  return null;
}

export function sanitizeName(name: string) {
  const base = name.split(/[\\/]/).pop() ?? "file";
  return base.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 80) || "file";
}

export async function savePrivateFile(ownerId: string, fileId: string, mime: Sniffed, data: Uint8Array) {
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" }[mime];
  const rel = path.join(/*turbopackIgnore: true*/ ownerId, `${fileId}.${ext}`);
  if (config.supabase) {
    const { createClient } = await import("@supabase/supabase-js");
    const sb = createClient(config.supabase.url, config.supabase.key, { auth: { persistSession: false } });
    const { error } = await sb.storage.from("buyer-files").upload(rel, data, { contentType: mime, upsert: false });
    if (error) throw new Error("storage_upload_failed");
    return `supabase:buyer-files/${rel}`;
  }
  // Outside /public: only reachable through the owner-checked route /api/files/[id].
  const abs = path.resolve(/*turbopackIgnore: true*/ config.dataDir, "uploads", rel);
  await fs.mkdir(path.dirname(abs), { recursive: true, mode: 0o700 });
  await fs.writeFile(abs, data, { mode: 0o600 });
  return `local:${rel}`;
}

export async function readPrivateFile(storagePath: string): Promise<Uint8Array> {
  if (storagePath.startsWith("supabase:")) {
    const rel = storagePath.slice("supabase:buyer-files/".length);
    const { createClient } = await import("@supabase/supabase-js");
    const sb = createClient(config.supabase!.url, config.supabase!.key, { auth: { persistSession: false } });
    const { data, error } = await sb.storage.from("buyer-files").download(rel);
    if (error || !data) throw new Error("storage_download_failed");
    return new Uint8Array(await data.arrayBuffer());
  }
  const rel = storagePath.replace(/^local:/, "");
  const root = path.resolve(/*turbopackIgnore: true*/ config.dataDir, "uploads");
  const abs = path.resolve(/*turbopackIgnore: true*/ root, rel);
  if (!abs.startsWith(root + path.sep)) throw new Error("bad_path");
  return new Uint8Array(await fs.readFile(abs));
}

export function kindFromField(field: string): FileKind {
  return field === "plan" ? "plan" : field === "photo" ? "photo" : "other";
}
