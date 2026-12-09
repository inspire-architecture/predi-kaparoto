import type { Condition, Listing, Property, Source } from "./types";

export type Importance = "must" | "nice";

export interface SearchCriteria {
  budgetMax?: { value: number; importance: Importance };
  districts?: { value: string[]; importance: Importance };
  minAreaNet?: { value: number; importance: Importance };
  minBedrooms?: { value: number; importance: Importance };
  conditions?: { value: Condition[]; importance: Importance };
  maxMetroM?: { value: number; importance: Importance };
}

export interface OfferView {
  listingId: string;
  sourceName: string;
  priceEur: number;
  url: string;
  status: Listing["status"];
  lastCheckedAt: string;
  priceChanged?: { from: number; to: number; at: string };
}

export interface MatchResult {
  property: Property;
  offers: OfferView[];
  activePriceMin: number | null;
  activePriceMax: number | null;
  lastCheckedAt: string;
  fits: string[];
  misses: string[];
  unknowns: string[];
  score: number;
}

export interface SearchOutcome {
  results: MatchResult[];
  excludedByMust: number;
}

const fmt = (n: number) => n.toLocaleString("bg-BG");

export const DISTRICTS = [
  "Банишора", "Витоша", "Гео Милев", "Дружба 2", "Изток", "Красно село", "Лозенец", "Люлин 5",
  "Манастирски ливади", "Младост 1", "Надежда 2", "Оборище", "Овча купел", "Студентски град",
];
export const CONDITIONS: Condition[] = ["завършен", "обзаведен", "за ремонт", "акт 14", "акт 15", "акт 16"];

export function buildOffers(listings: Listing[], sources: Source[]): OfferView[] {
  return listings
    .map((l) => {
      const pc = [...l.history].reverse().find((h) => h.field === "priceEur");
      return {
        listingId: l.id,
        sourceName: sources.find((s) => s.id === l.sourceId)?.name ?? l.sourceId,
        priceEur: l.priceEur,
        url: l.url,
        status: l.status,
        lastCheckedAt: l.lastCheckedAt,
        priceChanged: pc ? { from: Number(pc.from), to: Number(pc.to), at: pc.at } : undefined,
      };
    })
    .sort((a, b) => (a.status === b.status ? a.priceEur - b.priceEur : a.status === "active" ? -1 : 1));
}

/**
 * Pure matching. Ranking depends only on the buyer's criteria and the
 * property's data — never on which source or agency supplied it.
 */
export function evaluate(property: Property, listings: Listing[], sources: Source[], c: SearchCriteria) {
  const offers = buildOffers(listings, sources);
  const active = offers.filter((o) => o.status === "active");
  const prices = active.map((o) => o.priceEur);
  const min = prices.length ? Math.min(...prices) : null;
  const max = prices.length ? Math.max(...prices) : null;
  const fits: string[] = [];
  const misses: string[] = [];
  const unknowns: string[] = [];
  let mustFailed = false;
  let score = 0;

  const check = (
    imp: Importance,
    state: "ok" | "fail" | "unknown",
    okText: string,
    failText: string,
    unknownText: string,
  ) => {
    const w = imp === "must" ? 3 : 1;
    if (state === "ok") { fits.push(okText); score += w; }
    else if (state === "fail") { misses.push(failText); if (imp === "must") mustFailed = true; else score -= w; }
    else { unknowns.push(unknownText); score += imp === "must" ? 0.5 : 0; }
  };

  if (c.budgetMax) {
    const b = c.budgetMax.value;
    if (min === null) {
      check(c.budgetMax.importance, "unknown", "", "", "Няма активна оферта — последната обявена цена може да не е актуална");
    } else {
      check(
        c.budgetMax.importance,
        min <= b ? "ok" : "fail",
        `Обявена цена от ${fmt(min)} € е в бюджета ти`,
        `Обявената цена (${fmt(min)} €) е над бюджета ти от ${fmt(b)} €`,
        "",
      );
    }
  }
  if (c.districts && c.districts.value.length) {
    const ok = c.districts.value.includes(property.district);
    check(c.districts.importance, ok ? "ok" : "fail", `Квартал ${property.district}`, `Квартал ${property.district} не е в избраните`, "");
  }
  if (c.minAreaNet) {
    const a = property.areaNet;
    check(
      c.minAreaNet.importance,
      a === null ? "unknown" : a >= c.minAreaNet.value ? "ok" : "fail",
      `Използваема площ ${a} m² (по обявата)`,
      `Използваема площ ${a} m² е под желаните ${c.minAreaNet.value} m²`,
      "Използваемата площ не е посочена — не е потвърдено",
    );
  }
  if (c.minBedrooms) {
    const n = property.bedrooms;
    const want = c.minBedrooms.value;
    if (n === null) {
      check(c.minBedrooms.importance, "unknown", "", "", "Броят отделни спални не е потвърден (няма план)");
    } else if (property.bedroomsBasis === "listing_text") {
      if (n >= want) {
        unknowns.push(`Обявата посочва ${n} спални, но без план — отделните входове не са потвърдени`);
        score += c.minBedrooms.importance === "must" ? 1 : 0.5;
      } else {
        check(c.minBedrooms.importance, "fail", "", `Обявата посочва ${n} спални при търсени ${want}`, "");
      }
    } else {
      check(
        c.minBedrooms.importance,
        n >= want ? "ok" : "fail",
        `${n} отделни спални според плана`,
        `Планът показва ${n} отделни спални при търсени ${want}`,
        "",
      );
    }
  }
  if (c.conditions && c.conditions.value.length) {
    const st = property.condition;
    check(
      c.conditions.importance,
      st === "неизвестно" ? "unknown" : c.conditions.value.includes(st) ? "ok" : "fail",
      `Състояние: ${st}`,
      `Състояние „${st}“ не е сред избраните`,
      "Състоянието не е посочено",
    );
  }
  if (c.maxMetroM) {
    const m = property.metro;
    check(
      c.maxMetroM.importance,
      m === null ? "unknown" : m.distanceM <= c.maxMetroM.value ? "ok" : "fail",
      m ? `Около ${fmt(m.distanceM)} м до метро „${m.station}“` : "",
      m ? `Около ${fmt(m.distanceM)} м до метро — над ${fmt(c.maxMetroM.value)} м` : "",
      "Няма достоверни данни за разстоянието до метро",
    );
  }
  if (!property.hasPlan) unknowns.push("Няма план или схема в обявата");

  const lastCheckedAt = offers.map((o) => o.lastCheckedAt).sort().at(-1) ?? property.updatedAt;
  return {
    mustFailed,
    result: { property, offers, activePriceMin: min, activePriceMax: max, lastCheckedAt, fits, misses, unknowns, score } satisfies MatchResult,
  };
}

export function search(properties: Property[], listings: Listing[], sources: Source[], c: SearchCriteria): SearchOutcome {
  let excludedByMust = 0;
  const results: MatchResult[] = [];
  for (const p of properties) {
    const ls = listings.filter((l) => l.propertyId === p.id);
    if (ls.length === 0) continue;
    const { mustFailed, result } = evaluate(p, ls, sources, c);
    if (mustFailed) { excludedByMust++; continue; }
    results.push(result);
  }
  results.sort((a, b) => {
    const aActive = a.activePriceMin !== null ? 0 : 1;
    const bActive = b.activePriceMin !== null ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    if (b.score !== a.score) return b.score - a.score;
    return (a.activePriceMin ?? Infinity) - (b.activePriceMin ?? Infinity);
  });
  return { results, excludedByMust };
}

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const many = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const imp = (v: string | string[] | undefined): Importance => (one(v) === "must" ? "must" : "nice");
const num = (v: string | string[] | undefined) => {
  const n = Number(one(v));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

/** URL search params → criteria. Budget defaults to "must"; everything else to "nice". */
export function parseCriteria(sp: Params): SearchCriteria {
  const c: SearchCriteria = {};
  const budget = num(sp.budget);
  if (budget) c.budgetMax = { value: budget, importance: one(sp.budget_imp) === "nice" ? "nice" : "must" };
  const d = many(sp.district).filter((x) => DISTRICTS.includes(x));
  if (d.length) c.districts = { value: d, importance: imp(sp.district_imp) };
  const area = num(sp.area);
  if (area) c.minAreaNet = { value: area, importance: imp(sp.area_imp) };
  const bed = num(sp.bedrooms);
  if (bed) c.minBedrooms = { value: Math.min(bed, 6), importance: imp(sp.bedrooms_imp) };
  const cond = many(sp.condition).filter((x): x is Condition => (CONDITIONS as string[]).includes(x));
  if (cond.length) c.conditions = { value: cond, importance: imp(sp.condition_imp) };
  const metro = num(sp.metro);
  if (metro) c.maxMetroM = { value: metro, importance: imp(sp.metro_imp) };
  return c;
}
