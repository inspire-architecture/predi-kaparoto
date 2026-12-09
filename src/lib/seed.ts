import type { Listing, PossibleDuplicate, Property, Source } from "./types";

/**
 * Fictional demo data. Every property is flagged demo:true and shown with a
 * "ДЕМО" label. Agencies, companies, EIKs and URLs are invented (example.com).
 */
const T0 = "2026-11-20T09:00:00.000Z";
const CHECKED = "2026-12-07T08:30:00.000Z";

export const demoSources: Source[] = [
  {
    id: "demo-lipa",
    name: "Демо агенция „Липа“ (фиктивна)",
    kind: "demo",
    enabled: true,
    rights: { accessConfirmed: true, fields: ["all"], photos: true, storage: true, display: true, note: "Фиктивни данни за демонстрация" },
  },
  {
    id: "demo-bryast",
    name: "Демо агенция „Бряст“ (фиктивна)",
    kind: "demo",
    enabled: true,
    rights: { accessConfirmed: true, fields: ["all"], photos: true, storage: true, display: true, note: "Фиктивни данни за демонстрация" },
  },
  {
    id: "agency-feed-pilot",
    name: "Пилотна агенция (CSV/XML импорт)",
    kind: "agency_feed",
    enabled: true,
    rights: {
      accessConfirmed: true,
      fields: ["external_id", "url", "price_eur", "district", "area_net", "area_gross", "bedrooms", "floor", "total_floors", "construction", "condition", "year_built", "cadastral_id", "title"],
      photos: false,
      storage: true,
      display: true,
      note: "Шаблон: попълнете реалното споразумение преди първи импорт",
    },
  },
  {
    id: "portal-adapter",
    name: "Голям портал (адаптер)",
    kind: "portal_adapter",
    enabled: false,
    rights: { accessConfirmed: false, fields: [], photos: false, storage: false, display: false, note: "Изключен: няма потвърден достъп и права" },
  },
];

type P = Omit<Property, "demo" | "createdAt" | "updatedAt" | "description" | "photoHue" | "construction" | "condition" | "yearBuilt" | "areaGross" | "totalFloors" | "addressHint"> &
  Partial<Pick<Property, "description" | "construction" | "condition" | "yearBuilt" | "areaGross" | "totalFloors" | "addressHint">>;

function prop(p: P, hue: number): Property {
  return {
    demo: true,
    description: "",
    construction: "тухла",
    condition: "завършен",
    yearBuilt: null,
    areaGross: null,
    totalFloors: null,
    addressHint: p.district,
    ...p,
    photoHue: hue,
    createdAt: T0,
    updatedAt: CHECKED,
  };
}

const metro = (station: string, distanceM: number) => ({
  station,
  distanceM,
  basis: "Демо изчисление: пешеходен маршрут от адреса в обявата до вход на станцията",
});

export const demoProperties: Property[] = [
  prop({
    id: "p01", title: "Тристаен в Лозенец, близо до парк", district: "Лозенец", addressHint: "ул. „Демо“, Лозенец",
    areaNet: 72, areaGross: 86, bedrooms: 2, bedroomsBasis: "plan", floor: 4, totalFloors: 6, construction: "тухла",
    condition: "завършен", yearBuilt: 2009, metro: metro("Джеймс Баучер", 650), hasPlan: true,
    planFacts: {
      label: "Схема от обявата (Демо агенция „Липа“), стр. 1", totalNetArea: 68.4, dimensioned: true,
      rooms: [
        { name: "Дневна с кухня", area: 27.1 }, { name: "Спалня 1", area: 13.8, separateEntrance: true },
        { name: "Спалня 2", area: 10.2, separateEntrance: true }, { name: "Баня", area: 5.1 },
        { name: "Коридор", area: 7.6 }, { name: "Тераса", area: 4.6 },
      ],
    },
    cadastralId: "68134.903.1001.1.12",
    seller: { name: "Физическо лице (по обявата)", linkedToBuilding: false },
    description: "Две отделни спални, южно изложение, мазе. Обявен в две агенции на различни цени.",
  }, 150),
  prop({
    id: "p02", title: "Двустаен в Гео Милев", district: "Гео Милев", areaNet: 54, areaGross: 63, bedrooms: 1, bedroomsBasis: "plan",
    floor: 2, totalFloors: 8, construction: "тухла", condition: "обзаведен", yearBuilt: 1998, metro: metro("Гео Милев", 400),
    hasPlan: true,
    planFacts: { label: "Схема от обявата, стр. 1", totalNetArea: 53.6, dimensioned: true, rooms: [
      { name: "Дневна", area: 19.5 }, { name: "Спалня", area: 12.9, separateEntrance: true }, { name: "Кухня", area: 8.4 }, { name: "Баня", area: 4.2 }, { name: "Коридор", area: 6.0 } ] },
    cadastralId: "68134.405.220.3.7", description: "Обзаведен, с отделна кухня.",
  }, 30),
  prop({
    id: "p03", title: "Тристаен в Младост 1 до метро", district: "Младост 1", areaNet: 78, areaGross: 95, bedrooms: 2, bedroomsBasis: "plan",
    floor: 6, totalFloors: 8, construction: "ЕПК", condition: "завършен", yearBuilt: 1986, metro: metro("Младост 1", 300),
    hasPlan: true,
    planFacts: { label: "Схема от обявата, стр. 1", totalNetArea: 77.2, dimensioned: false, rooms: [
      { name: "Дневна" }, { name: "Спалня 1", separateEntrance: true }, { name: "Спалня 2", separateEntrance: true }, { name: "Кухня" }, { name: "Баня" } ] },
    cadastralId: null, description: "Цената е намалена през ноември.",
  }, 200),
  prop({
    id: "p04", title: "Нов тристаен в Манастирски ливади", district: "Манастирски ливади", areaNet: 81, areaGross: 101, bedrooms: 2,
    bedroomsBasis: "plan", floor: 3, totalFloors: 7, construction: "тухла", condition: "акт 15", yearBuilt: 2026, metro: metro("Европейски съюз", 1300),
    hasPlan: true,
    planFacts: { label: "Архитектурен план от инвеститора (демо), стр. 2", totalNetArea: 80.6, dimensioned: true, rooms: [
      { name: "Дневна с кухня", area: 31.4 }, { name: "Спалня 1", area: 14.2, separateEntrance: true }, { name: "Спалня 2", area: 11.9, separateEntrance: true },
      { name: "Баня 1", area: 5.0 }, { name: "Тоалетна", area: 2.1 }, { name: "Коридор", area: 9.8 }, { name: "Тераса", area: 6.2 } ] },
    cadastralId: "68134.1938.1520.2.9",
    seller: { name: "„Демо Инвест“ ЕООД (фиктивно)", linkedToBuilding: true, eik: "ДЕМО-999000111", registry: "Търговски регистър (демо запис)", document: "Разрешение за строеж № ДЕМО-12/2024", checkedAt: "2026-12-01", sourceRef: "Демо: разрешение за строеж, приложено към обявата" },
    investor: { name: "„Демо Инвест“ ЕООД (фиктивно)", linkedToBuilding: true, eik: "ДЕМО-999000111", registry: "Търговски регистър (демо запис)", document: "Разрешение за строеж № ДЕМО-12/2024", checkedAt: "2026-12-01", sourceRef: "Демо: разрешение за строеж, приложено към обявата" },
    builder: { name: "„Демо Строй“ ООД (фиктивно)", linkedToBuilding: false },
    description: "Сграда на Акт 15. Обявата посочва инвеститор и строител.",
  }, 95),
  prop({
    id: "p05", title: "Двустаен в Люлин 5", district: "Люлин 5", areaNet: 58, areaGross: 70, bedrooms: 1, bedroomsBasis: "plan", floor: 9,
    totalFloors: 12, construction: "панел", condition: "за ремонт", yearBuilt: 1984, metro: metro("Люлин", 900), hasPlan: true,
    planFacts: { label: "Схема от обявата, стр. 1", totalNetArea: 57.0, dimensioned: false, rooms: [ { name: "Дневна" }, { name: "Спалня", separateEntrance: true }, { name: "Кухня" }, { name: "Баня с тоалетна" } ] },
    cadastralId: null, description: "Нуждае се от основен ремонт.",
  }, 15),
  prop({
    id: "p06", title: "Тристаен в Изток със спалня през дневна", district: "Изток", areaNet: 74, areaGross: 90, bedrooms: 1,
    bedroomsBasis: "plan", floor: 3, totalFloors: 5, construction: "тухла", condition: "завършен", yearBuilt: 1972, metro: metro("Жолио Кюри", 950),
    hasPlan: true,
    planFacts: { label: "Схема от обявата, стр. 1", totalNetArea: 73.5, dimensioned: true, rooms: [
      { name: "Дневна", area: 24.0 }, { name: "Спалня 1", area: 14.0, separateEntrance: true }, { name: "Стая (достъп през дневната)", area: 11.0, separateEntrance: false },
      { name: "Кухня", area: 9.0 }, { name: "Баня", area: 4.5 }, { name: "Коридор", area: 11.0 } ] },
    cadastralId: "68134.401.77.1.4", description: "Обявен като тристаен; втората стая е проходна през дневната.",
  }, 260),
  prop({
    id: "p07", title: "Апартамент в Надежда 2 (непълни данни)", district: "Надежда 2", areaNet: null, areaGross: 85, bedrooms: null,
    bedroomsBasis: "unknown", floor: null, totalFloors: null, construction: "неизвестно", condition: "неизвестно", yearBuilt: null, metro: null,
    hasPlan: false, cadastralId: null, description: "Обявата съдържа само обща площ и снимки, без план и без етаж.",
  }, 50),
  prop({
    id: "p08", title: "Двустаен в Студентски град", district: "Студентски град", areaNet: 49, areaGross: 61, bedrooms: 1, bedroomsBasis: "listing_text",
    floor: 1, totalFloors: 6, construction: "тухла", condition: "акт 16", yearBuilt: 2021, metro: null, hasPlan: false,
    cadastralId: "68134.1607.3301.1.2", description: "Обявата описва една спалня; план няма. Метро: няма достоверни данни за разстоянието.",
  }, 320),
  prop({
    id: "p09", title: "Четиристаен в Оборище", district: "Оборище", areaNet: 104, areaGross: 126, bedrooms: 3, bedroomsBasis: "plan", floor: 2,
    totalFloors: 4, construction: "тухла", condition: "за ремонт", yearBuilt: 1938, metro: metro("Васил Левски", 700), hasPlan: true,
    planFacts: { label: "Схема от обявата, стр. 1", totalNetArea: 103.0, dimensioned: false, rooms: [ { name: "Дневна" }, { name: "Спалня 1", separateEntrance: true }, { name: "Спалня 2", separateEntrance: true }, { name: "Спалня 3", separateEntrance: true }, { name: "Кухня" }, { name: "Баня" } ] },
    cadastralId: "68134.100.45.1.3", description: "Стара тухла, високи тавани.",
  }, 180),
  prop({
    id: "p10", title: "Тристаен в Младост 1А", district: "Младост 1", areaNet: 74, areaGross: 92, bedrooms: 2, bedroomsBasis: "listing_text", floor: 5,
    totalFloors: 8, construction: "ЕПК", condition: "завършен", yearBuilt: 1983, metro: metro("Младост 1", 700), hasPlan: false,
    cadastralId: null, description: "Възможен дубликат на друга обява (вижте административния преглед).",
  }, 210),
  prop({
    id: "p11", title: "Тристаен в Младост 1 (друга агенция)", district: "Младост 1", areaNet: 75, areaGross: 92, bedrooms: 2, bedroomsBasis: "listing_text",
    floor: 5, totalFloors: 8, construction: "ЕПК", condition: "завършен", yearBuilt: 1983, metro: metro("Младост 1", 700), hasPlan: false,
    cadastralId: null, description: "Сходни параметри с друга обява; не е потвърдено, че е същият имот.",
  }, 215),
  prop({
    id: "p12", title: "Двустаен в Красно село", district: "Красно село", areaNet: 60, areaGross: 72, bedrooms: 1, bedroomsBasis: "plan",
    floor: 4, totalFloors: 7, construction: "тухла", condition: "завършен", yearBuilt: 2005, metro: metro("Красно село", 500), hasPlan: true,
    planFacts: { label: "Схема от обявата, стр. 1", totalNetArea: 59.5, dimensioned: true, rooms: [ { name: "Дневна с кухня", area: 26 }, { name: "Спалня", area: 14, separateEntrance: true }, { name: "Баня", area: 5 }, { name: "Коридор", area: 7 }, { name: "Тераса", area: 7.5 } ] },
    cadastralId: "68134.304.512.1.18", description: "Обявата е свалена от източника. Това не означава, че имотът е продаден.",
  }, 120),
  prop({
    id: "p13", title: "Тристаен в Овча купел 2", district: "Овча купел", areaNet: 70, areaGross: 88, bedrooms: 2, bedroomsBasis: "plan",
    floor: 7, totalFloors: 9, construction: "тухла", condition: "акт 16", yearBuilt: 2019, metro: metro("Овча купел", 450), hasPlan: true,
    planFacts: { label: "Схема от обявата, стр. 1", totalNetArea: 69.8, dimensioned: true, rooms: [
      { name: "Дневна с кухня", area: 28 }, { name: "Спалня 1", area: 13, separateEntrance: true }, { name: "Спалня 2", area: 10.5, separateEntrance: true }, { name: "Баня", area: 5.3 }, { name: "Коридор", area: 7 }, { name: "Тераса", area: 6 } ] },
    cadastralId: "68134.4083.6020.1.33", description: "Сграда с Акт 16, паркомясто срещу доплащане.",
    investor: { name: "Неустановен инвеститор", linkedToBuilding: false },
  }, 140),
  prop({
    id: "p14", title: "Тристаен в Дружба 2", district: "Дружба 2", areaNet: 66, areaGross: 82, bedrooms: 2, bedroomsBasis: "listing_text", floor: 8,
    totalFloors: 15, construction: "панел", condition: "обзаведен", yearBuilt: 1985, metro: metro("Искърско шосе", 1600), hasPlan: false,
    cadastralId: null, description: "Обявата казва „две спални“, без план.",
  }, 240),
];

const L = (
  id: string, propertyId: string, sourceId: string, externalId: string, priceEur: number,
  extra: Partial<Listing> = {},
): Listing => ({
  id, propertyId, sourceId, externalId, priceEur,
  url: `https://example.com/demo/${sourceId}/${externalId}`,
  status: "active", firstSeenAt: T0, lastCheckedAt: CHECKED, history: [], rawTitle: "", ...extra,
});

export const demoListings: Listing[] = [
  L("l01a", "p01", "demo-lipa", "LIPA-1001", 189000, { rawTitle: "3-стаен, Лозенец, 86 кв.м" }),
  L("l01b", "p01", "demo-bryast", "BR-77", 184500, { rawTitle: "Тристаен апартамент Лозенец", firstSeenAt: "2026-11-25T10:00:00.000Z" }),
  L("l02", "p02", "demo-lipa", "LIPA-1002", 142000),
  L("l03", "p03", "demo-bryast", "BR-80", 165000, {
    history: [{ at: "2026-11-28T10:00:00.000Z", field: "priceEur", from: 172000, to: 165000 }],
  }),
  L("l04", "p04", "demo-lipa", "LIPA-1004", 198000),
  L("l05", "p05", "demo-bryast", "BR-81", 98000),
  L("l06", "p06", "demo-lipa", "LIPA-1006", 176000),
  L("l07", "p07", "demo-bryast", "BR-82", 119000),
  L("l08", "p08", "demo-lipa", "LIPA-1008", 115000),
  L("l09", "p09", "demo-bryast", "BR-83", 285000),
  L("l10", "p10", "demo-lipa", "LIPA-1010", 158000),
  L("l11", "p11", "demo-bryast", "BR-84", 161500),
  L("l12", "p12", "demo-lipa", "LIPA-1012", 149000, {
    status: "removed",
    history: [{ at: "2026-12-05T08:00:00.000Z", field: "status", from: "active", to: "removed" }],
  }),
  L("l13", "p13", "demo-bryast", "BR-85", 172000),
  L("l14", "p14", "demo-lipa", "LIPA-1014", 139000),
];

export const demoDuplicates: PossibleDuplicate[] = [
  {
    id: "dup-l10-l11", listingA: "l10", listingB: "l11", status: "open", createdAt: T0,
    reason: "Същи квартал и етаж, площ 74 vs 75 m², цена в рамките на 3%. Няма кадастрален идентификатор — не са обединени.",
  },
];
