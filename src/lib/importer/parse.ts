import { XMLParser } from "fast-xml-parser";

export type RawRow = Record<string, string>;

/** RFC 4180-style CSV: quoted fields, escaped quotes, CRLF/LF, optional BOM. */
export function parseCsv(text: string): RawRow[] {
  const src = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  if (rows.length === 0) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? "").trim()])));
}

/** <listings><listing><external_id>…</external_id>…</listing></listings> */
export function parseXml(text: string): RawRow[] {
  const parser = new XMLParser({
    ignoreAttributes: true,
    parseTagValue: false,
    processEntities: true,
    // No DTD/entity expansion beyond the XML built-ins.
    htmlEntities: false,
    isArray: (name) => name === "listing",
  });
  const doc = parser.parse(text);
  const items: unknown[] = doc?.listings?.listing ?? [];
  return items.map((it) =>
    Object.fromEntries(
      Object.entries(it as Record<string, unknown>).map(([k, v]) => [k.toLowerCase(), v == null ? "" : String(v).trim()]),
    ),
  );
}
