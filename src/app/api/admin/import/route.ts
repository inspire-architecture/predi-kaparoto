import type { NextRequest } from "next/server";
import { isAdmin } from "@/lib/admin";
import { MAX_IMPORT_BYTES, runImport } from "@/lib/importer/run";
import { fail, json, sameOrigin } from "@/lib/http";

export async function POST(req: NextRequest) {
  if (!(await isAdmin(req))) return fail("Не е намерено", 404);
  if (!req.headers.get("x-admin-token") && !sameOrigin(req)) return fail("forbidden", 403);
  const fd = await req.formData();
  const file = fd.get("file");
  const sourceId = String(fd.get("sourceId") ?? "");
  if (!(file instanceof File) || file.size === 0) return fail("Избери файл");
  if (file.size > MAX_IMPORT_BYTES) return fail("Файлът е над 5 MB");
  const name = file.name.toLowerCase();
  const format = name.endsWith(".xml") ? "xml" : name.endsWith(".csv") ? "csv" : null;
  if (!format) return fail("Поддържаме само .csv и .xml");
  const text = new TextDecoder("utf-8", { fatal: false }).decode(await file.arrayBuffer());
  const run = await runImport({ sourceId, fileName: file.name, text, format, fullFeed: fd.get("fullFeed") === "on" });
  return json(run);
}
