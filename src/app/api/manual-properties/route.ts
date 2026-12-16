import type { NextRequest } from "next/server";
import { getStore } from "@/lib/store";
import { ensureOwnerId, newId } from "@/lib/session";
import { DISTRICTS } from "@/lib/search";
import { fail, json, sameOrigin } from "@/lib/http";
import type { Listing, Property } from "@/lib/types";
import { findForbiddenPersonalData } from "@/lib/pii";

/**
 * Add an external listing by link. We do NOT fetch third-party pages unless a
 * source with confirmed rights exists for that domain (none in the MVP), so the
 * buyer enters the key facts; the plan can be added in the check form.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const b = await req.json().catch(() => ({}));
  // The link is optional: a buyer may only have a screenshot or the seller's words.
  let url: URL | null = null;
  if (String(b.url ?? "").trim()) {
    try { url = new URL(String(b.url).trim()); } catch { return fail("Невалиден линк"); }
    if (url.protocol !== "https:" && url.protocol !== "http:") return fail("Невалиден линк");
  }
  const pasted = String(b.listingText ?? "").trim().slice(0, 3000);
  if (pasted) {
    const pii = findForbiddenPersonalData(pasted);
    if (pii) return fail(pii);
  }
  const district = DISTRICTS.includes(b.district) ? b.district : null;
  const price = Number(b.priceEur);
  const area = b.areaNet === "" || b.areaNet == null ? null : Number(b.areaNet);
  const bedrooms = b.bedrooms === "" || b.bedrooms == null ? null : Number(b.bedrooms);
  if (!district) return fail("Избери квартал");
  if (!Number.isFinite(price) || price < 10000 || price > 5_000_000) return fail("Обявената цена трябва да е между 10 000 и 5 000 000 €");
  if (area !== null && (!Number.isFinite(area) || area < 10 || area > 1000)) return fail("Невалидна площ");
  if (bedrooms !== null && (!Number.isInteger(bedrooms) || bedrooms < 0 || bedrooms > 10)) return fail("Невалиден брой спални");

  const floor = b.floor === "" || b.floor == null ? null : Number(b.floor);
  if (floor !== null && (!Number.isInteger(floor) || floor < -2 || floor > 60)) return fail("Невалиден етаж");
  const CONDS = ["завършен", "обзаведен", "за ремонт", "акт 14", "акт 15", "акт 16"] as const;
  const condition = (CONDS as readonly string[]).includes(b.condition) ? (b.condition as (typeof CONDS)[number]) : "неизвестно";
  // The buyer says which kind of area the number is; an unknown kind is not treated as net area.
  const areaKind = b.areaKind === "gross" ? "gross" : b.areaKind === "unknown" ? "unknown" : "net";
  const owner = await ensureOwnerId();
  const store = await getStore();
  const now = new Date().toISOString();
  const title = String(b.title ?? "").trim().slice(0, 120) || `Апартамент в ${district} (добавен от теб)`;
  const p: Property = {
    id: newId("man"), demo: false, ownerId: owner, title, district, addressHint: district, areaNet: areaKind === "net" ? area : null, areaGross: areaKind === "gross" ? area : null,
    bedrooms, bedroomsBasis: bedrooms === null ? "unknown" : "listing_text", floor, totalFloors: null, construction: "неизвестно",
    condition, yearBuilt: null, metro: null, hasPlan: false, cadastralId: null,
    description: pasted
      ? `Данните са въведени ръчно от теб. Не са проверени от нас.\n\nТекст от обявата, поставен от теб:\n${pasted}`
      : "Данните са въведени ръчно от теб. Не са проверени от нас.", photoHue: 90, createdAt: now, updatedAt: now,
  };
  await store.insertProperty(p);
  const l: Listing = {
    id: newId("lst"), propertyId: p.id, sourceId: "manual", externalId: p.id, url: url ? url.toString() : "", priceEur: Math.round(price),
    status: "active", firstSeenAt: now, lastCheckedAt: now, history: [], rawTitle: title,
  };
  if (!(await store.getSource("manual"))) {
    await store.upsertSource({ id: "manual", name: "Добавено ръчно от купувача", kind: "manual", enabled: true, rights: { accessConfirmed: true, fields: ["all"], photos: false, storage: true, display: false, note: "Видимо само за собственика" } });
  }
  await store.insertListing(l);
  return json({ id: p.id, readable: false, message: "Не четем автоматично страници на външни сайтове без разрешение. Добавихме данните, които въведе; планът може да се качи в проверката." });
}
