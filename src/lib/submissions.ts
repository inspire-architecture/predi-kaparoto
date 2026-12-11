import "server-only";
import { DISTRICTS } from "./search";
import { findForbiddenPersonalData, normalizeCadastralId } from "./pii";
import { newId } from "./session";
import type { Store } from "./store/types";
import type { Account, Condition, Construction, Listing, ListingSubmission, Property, Source } from "./types";

export const DIRECT_SOURCE_ID = "direct";
const DIRECT_SOURCE: Source = {
  id: DIRECT_SOURCE_ID,
  name: "Директно от собственик или агенция",
  kind: "manual",
  enabled: true,
  rights: { accessConfirmed: true, fields: ["all"], photos: false, storage: true, display: true, note: "Подадено през сайта; подателят декларира право да публикува данните. Прегледано преди публикуване." },
};

const CONSTRUCTIONS: Construction[] = ["тухла", "панел", "ЕПК", "пълзящ кофраж", "неизвестно"];
const CONDITIONS: Condition[] = ["завършен", "акт 14", "акт 15", "акт 16", "за ремонт", "обзаведен", "неизвестно"];

export const MAX_PENDING_PER_ACCOUNT = 5;

/** Optional integer in [min, max]; "" and null mean "not given". Returns undefined when invalid. */
function optInt(v: unknown, min: number, max: number): number | null | undefined {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
}
function optNum(v: unknown, min: number, max: number): number | null | undefined {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 10) / 10 : undefined;
}
const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export type ParseResult = { ok: true; value: ListingSubmission } | { ok: false; error: string };

/** Validate a listing sent from the form. Text is stored as data only; it is never sent to AI as instructions. */
export function parseSubmission(b: Record<string, unknown>, account: Account, now = new Date()): ParseResult {
  const role = b.role === "agency" ? "agency" : b.role === "owner" ? "owner" : null;
  if (!role) return { ok: false, error: "Избери дали си собственик или агенция" };
  const agencyName = role === "agency" ? text(b.agencyName, 120) : undefined;
  if (role === "agency" && !agencyName) return { ok: false, error: "Въведи името на агенцията" };
  const district = DISTRICTS.includes(String(b.district)) ? String(b.district) : null;
  if (!district) return { ok: false, error: "Избери квартал" };
  const title = text(b.title, 120);
  if (title.length < 5) return { ok: false, error: "Заглавието е твърде кратко" };
  const price = Number(b.priceEur);
  if (!Number.isFinite(price) || price < 10000 || price > 5_000_000) return { ok: false, error: "Цената трябва да е между 10 000 и 5 000 000 €" };
  const areaNet = optNum(b.areaNet, 10, 1000);
  const areaGross = optNum(b.areaGross, 10, 1200);
  if (areaNet === undefined || areaGross === undefined) return { ok: false, error: "Невалидна площ" };
  if (areaNet === null && areaGross === null) return { ok: false, error: "Въведи поне една площ" };
  if (areaNet !== null && areaGross !== null && areaNet > areaGross) return { ok: false, error: "Използваемата площ не може да е по-голяма от общата" };
  const bedrooms = optInt(b.bedrooms, 0, 10);
  const floor = optInt(b.floor, -2, 60);
  const totalFloors = optInt(b.totalFloors, 1, 60);
  const yearBuilt = optInt(b.yearBuilt, 1850, now.getFullYear() + 5);
  if (bedrooms === undefined) return { ok: false, error: "Невалиден брой спални" };
  if (floor === undefined || totalFloors === undefined) return { ok: false, error: "Невалиден етаж" };
  if (floor !== null && totalFloors !== null && floor > totalFloors) return { ok: false, error: "Етажът е над общия брой етажи" };
  if (yearBuilt === undefined) return { ok: false, error: "Невалидна година" };
  const construction = CONSTRUCTIONS.includes(b.construction as Construction) ? (b.construction as Construction) : "неизвестно";
  const condition = CONDITIONS.includes(b.condition as Condition) ? (b.condition as Condition) : "неизвестно";
  let cadastralId: string | null = null;
  if (text(b.cadastralId, 40)) {
    cadastralId = normalizeCadastralId(text(b.cadastralId, 40));
    if (!cadastralId) return { ok: false, error: "Невалиден кадастрален идентификатор (пример: 68134.903.1001.1.12)" };
  }
  let url: string | undefined;
  if (text(b.url, 500)) {
    try {
      const u = new URL(text(b.url, 500));
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
      url = u.toString();
    } catch { return { ok: false, error: "Невалиден линк" }; }
  }
  const description = String(b.description ?? "").trim().slice(0, 2000);
  if (description.length < 30) return { ok: false, error: "Опиши имота в поне няколко изречения" };
  const pii = findForbiddenPersonalData([title, description, agencyName ?? ""].join("\n"));
  if (pii) return { ok: false, error: pii };
  if (b.rightsDeclared !== true) return { ok: false, error: "Потвърди, че имаш право да публикуваш тези данни" };

  return {
    ok: true,
    value: {
      id: newId("sub"), ownerId: account.id, contactEmail: account.email, role, agencyName, title, district,
      priceEur: Math.round(price), areaNet, areaGross, bedrooms, floor, totalFloors, construction, condition, yearBuilt,
      cadastralId, url, description, rightsDeclared: true, status: "pending_review", createdAt: now.toISOString(),
    },
  };
}

/**
 * Publish a reviewed submission. With a cadastral ID that already exists we add
 * an offer to that property (secure match); otherwise we create a new property.
 * Running it twice does nothing the second time.
 */
export async function publishSubmission(store: Store, s: ListingSubmission, now = new Date()): Promise<ListingSubmission> {
  if (s.status === "published") return s;
  const at = now.toISOString();
  if (!(await store.getSource(DIRECT_SOURCE_ID))) await store.upsertSource(DIRECT_SOURCE);
  let property = s.cadastralId ? await store.findPropertyByCadastralId(s.cadastralId) : null;
  if (property?.ownerId) property = null; // never attach to someone's private record
  if (!property) {
    property = {
      id: newId("prp"), demo: false, title: s.title, district: s.district, addressHint: s.district,
      areaNet: s.areaNet, areaGross: s.areaGross, bedrooms: s.bedrooms, bedroomsBasis: s.bedrooms === null ? "unknown" : "listing_text",
      floor: s.floor, totalFloors: s.totalFloors, construction: s.construction, condition: s.condition, yearBuilt: s.yearBuilt,
      metro: null, hasPlan: false, cadastralId: s.cadastralId, description: s.description,
      photoHue: [...s.id].reduce((h, c) => (h + c.charCodeAt(0)) % 360, 0), createdAt: at, updatedAt: at,
    } satisfies Property;
    await store.insertProperty(property);
  }
  if (!(await store.findListing(DIRECT_SOURCE_ID, s.id))) {
    const l: Listing = {
      id: newId("lst"), propertyId: property.id, sourceId: DIRECT_SOURCE_ID, externalId: s.id, url: s.url ?? "",
      priceEur: s.priceEur, status: "active", firstSeenAt: at, lastCheckedAt: at, history: [], rawTitle: s.title,
    };
    await store.insertListing(l);
  }
  return { ...s, status: "published", propertyId: property.id, reviewedAt: at };
}
