import "server-only";
import { getStore } from "../store";
import { newId } from "../session";
import type { ImportError, ImportRun, Listing, ListingChange, Property } from "../types";
import { parseCsv, parseXml, type RawRow } from "./parse";
import { ImportRowSchema, KNOWN_FIELDS, type ImportRow } from "./validate";

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;

/**
 * Agency feed import. Idempotent on (source_id, external_id).
 * - Secure match (same cadastral id) attaches a new listing to an existing property.
 * - Similar-looking listings are only flagged as possible duplicates, never merged.
 * - In a full feed, a missing listing becomes "removed" — not "sold".
 */
export async function runImport(opts: { sourceId: string; fileName: string; text: string; format: "csv" | "xml"; fullFeed: boolean }): Promise<ImportRun> {
  const store = await getStore();
  const now = new Date().toISOString();
  const run: ImportRun = {
    id: newId("imp"), sourceId: opts.sourceId, format: opts.format, fileName: opts.fileName.slice(0, 120), at: now,
    created: 0, updated: 0, unchanged: 0, removed: 0, mergedBySecureMatch: 0, possibleDuplicates: 0, errors: [],
  };
  const err = (e: ImportError) => run.errors.push(e);

  const source = await store.getSource(opts.sourceId);
  if (!source) { err({ row: 0, field: "source", message: "Непознат източник" }); return finish(); }
  if (!source.enabled || !source.rights.accessConfirmed || !source.rights.storage || !source.rights.display) {
    err({ row: 0, field: "source", message: "Източникът не е активиран: няма потвърден достъп и права за съхранение и показване" });
    return finish();
  }

  let rows: RawRow[];
  try {
    rows = opts.format === "csv" ? parseCsv(opts.text) : parseXml(opts.text);
  } catch {
    err({ row: 0, field: "file", message: "Файлът не може да бъде прочетен като " + opts.format.toUpperCase() });
    return finish();
  }
  if (rows.length === 0) { err({ row: 0, field: "file", message: "Няма редове с данни" }); return finish(); }
  if (rows.length > MAX_IMPORT_ROWS) { err({ row: 0, field: "file", message: `Над ${MAX_IMPORT_ROWS} реда` }); return finish(); }

  const unknown = Object.keys(rows[0]).filter((k) => !KNOWN_FIELDS.includes(k));
  if (unknown.length) err({ row: 0, field: unknown.join(", "), message: "Непознати колони — пропуснати" });
  const allowed = source.rights.fields;
  const notAllowed = KNOWN_FIELDS.filter((f) => !allowed.includes("all") && !allowed.includes(f) && f !== "status" && rows.some((r) => (r[f] ?? "") !== ""));
  if (notAllowed.length) err({ row: 0, field: notAllowed.join(", "), message: "Полетата не са разрешени от споразумението с източника — пропуснати" });

  const seen = new Set<string>();
  const valid: { line: number; row: ImportRow }[] = [];
  rows.forEach((raw, i) => {
    const line = i + 2; // header is line 1
    const filtered: RawRow = {};
    for (const f of KNOWN_FIELDS) filtered[f] = notAllowed.includes(f) ? "" : (raw[f] ?? "");
    const r = ImportRowSchema.safeParse(filtered);
    if (!r.success) {
      for (const iss of r.error.issues) err({ row: line, externalId: raw.external_id, field: String(iss.path[0] ?? "?"), message: iss.message });
      return;
    }
    if (seen.has(r.data.external_id)) {
      err({ row: line, externalId: r.data.external_id, field: "external_id", message: "повтаря се във файла — редът е пропуснат" });
      return;
    }
    seen.add(r.data.external_id);
    valid.push({ line, row: r.data });
  });

  for (const { row } of valid) {
    const existing = await store.findListing(source.id, row.external_id);
    if (existing) {
      const changes: ListingChange[] = [];
      const cmp = (field: keyof Listing, to: string | number) => {
        const from = existing[field] as string | number;
        if (from !== to) changes.push({ at: now, field, from, to });
      };
      cmp("priceEur", row.price_eur);
      cmp("status", row.status);
      cmp("url", row.url);
      cmp("rawTitle", row.title);
      const updated: Listing = {
        ...existing, priceEur: row.price_eur, status: row.status, url: row.url, rawTitle: row.title,
        lastCheckedAt: now, history: [...existing.history, ...changes],
      };
      await store.updateListing(updated);
      const prop = await store.getProperty(existing.propertyId);
      if (prop && !prop.demo) {
        const next = applyRowToProperty(prop, row, now);
        if (JSON.stringify(next) !== JSON.stringify({ ...prop, updatedAt: now })) { await store.updateProperty(next); if (!changes.length) changes.push({ at: now, field: "property", from: null, to: null }); }
      }
      if (changes.length) run.updated++; else run.unchanged++;
      continue;
    }

    let property: Property | null = row.cadastral_id ? await store.findPropertyByCadastralId(row.cadastral_id) : null;
    if (property) run.mergedBySecureMatch++;
    else {
      property = applyRowToProperty(blankProperty(now), row, now);
      await store.insertProperty(property);
    }
    const listing: Listing = {
      id: newId("lst"), propertyId: property.id, sourceId: source.id, externalId: row.external_id, url: row.url,
      priceEur: row.price_eur, status: row.status, firstSeenAt: now, lastCheckedAt: now, history: [], rawTitle: row.title,
    };
    await store.insertListing(listing);
    run.created++;
    if (!row.cadastral_id) run.possibleDuplicates += await flagPossibleDuplicates(listing, property);
  }

  if (opts.fullFeed && run.errors.every((e) => e.row !== 0 || e.field !== "file")) {
    const all = await store.listListings();
    for (const l of all.filter((x) => x.sourceId === source.id && x.status === "active" && !seen.has(x.externalId))) {
      await store.updateListing({
        ...l, status: "removed", lastCheckedAt: now,
        history: [...l.history, { at: now, field: "status", from: "active", to: "removed" }],
      });
      run.removed++;
    }
  }
  return finish();

  async function finish() {
    run.errors = run.errors.slice(0, 500);
    await store.insertImportRun(run);
    return run;
  }
}

function blankProperty(now: string): Property {
  return {
    id: newId("prp"), demo: false, title: "", district: "", addressHint: "", areaNet: null, areaGross: null, bedrooms: null,
    bedroomsBasis: "unknown", floor: null, totalFloors: null, construction: "неизвестно", condition: "неизвестно", yearBuilt: null,
    metro: null, hasPlan: false, cadastralId: null, description: "", photoHue: Math.floor(Math.random() * 360), createdAt: now, updatedAt: now,
  };
}

function applyRowToProperty(p: Property, r: ImportRow, now: string): Property {
  return {
    ...p,
    title: r.title || p.title || `Апартамент в ${r.district}`,
    district: r.district,
    addressHint: r.district,
    areaNet: r.area_net,
    areaGross: r.area_gross,
    bedrooms: r.bedrooms_basis === "unknown" ? null : r.bedrooms,
    bedroomsBasis: r.bedrooms === null ? "unknown" : r.bedrooms_basis,
    floor: r.floor,
    totalFloors: r.total_floors,
    construction: r.construction,
    condition: r.condition,
    yearBuilt: r.year_built,
    // Metro only with a station AND a distance; basis is the agency's statement.
    metro: r.metro_station && r.metro_distance_m !== null
      ? { station: r.metro_station, distanceM: r.metro_distance_m, basis: "Посочено от агенцията в импорта (непроверено от нас)" }
      : null,
    hasPlan: r.has_plan === "yes",
    cadastralId: r.cadastral_id ?? p.cadastralId,
    updatedAt: now,
  };
}

async function flagPossibleDuplicates(listing: Listing, property: Property): Promise<number> {
  const store = await getStore();
  if (property.areaNet === null) return 0;
  const others = (await store.listListings()).filter((l) => l.id !== listing.id && l.status === "active" && l.propertyId !== property.id);
  const props = await store.getPropertiesByIds([...new Set(others.map((o) => o.propertyId))]);
  let n = 0;
  for (const o of others) {
    const op = props.find((p) => p.id === o.propertyId);
    if (!op || op.ownerId || op.district !== property.district || op.areaNet === null) continue;
    const areaClose = Math.abs(op.areaNet - property.areaNet) <= 2;
    const floorSame = op.floor !== null && op.floor === property.floor;
    const priceClose = Math.abs(o.priceEur - listing.priceEur) / Math.max(o.priceEur, listing.priceEur) <= 0.1;
    if (areaClose && floorSame && priceClose) {
      const inserted = await store.insertDuplicateIfNew({
        id: newId("dup"), listingA: o.id, listingB: listing.id, status: "open", createdAt: new Date().toISOString(),
        reason: `Същи квартал и етаж, площ ${op.areaNet} vs ${property.areaNet} m², цени в рамките на 10%. Не са обединени — нужно е ръчно потвърждение.`,
      });
      if (inserted) n++;
    }
  }
  return n;
}
