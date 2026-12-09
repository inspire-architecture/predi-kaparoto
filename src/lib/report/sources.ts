import type { Listing, Order, Property, Source, StoredFile } from "../types";
import type { SourceEntry } from "./schema";

const d = (iso: string) => iso.slice(0, 10);

/** Everything the analysis may cite. Ids are what the model must reference. */
export function buildSourceCatalog(p: Property, listings: Listing[], sources: Source[], files: StoredFile[], order: Order): SourceEntry[] {
  const out: SourceEntry[] = [];
  listings.forEach((l, i) => {
    const s = sources.find((x) => x.id === l.sourceId);
    out.push({
      id: `L${i + 1}`,
      kind: "listing",
      label: `Обява: ${s?.name ?? l.sourceId} (${l.externalId})${l.status === "removed" ? " — свалена" : ""}`,
      date: d(l.lastCheckedAt),
      text: [
        `Обявена цена ${l.priceEur} EUR`,
        p.areaNet !== null ? `Използваема площ ${p.areaNet} m²` : "Използваема площ: не е посочена",
        p.areaGross !== null ? `Обща площ ${p.areaGross} m²` : "",
        p.bedrooms !== null ? `Спални по обявата: ${p.bedrooms}` : "",
        p.floor !== null ? `Етаж ${p.floor}${p.totalFloors ? ` от ${p.totalFloors}` : ""}` : "",
        `Конструкция ${p.construction}; състояние ${p.condition}`,
        p.description,
      ].filter(Boolean).join("\n"),
    });
  });
  if (p.planFacts) {
    out.push({
      id: "PL",
      kind: "listing_plan",
      label: p.planFacts.label,
      date: d(listings[0]?.lastCheckedAt ?? p.updatedAt),
      text: [
        p.planFacts.totalNetArea ? `Сума на площите по схемата ${p.planFacts.totalNetArea} m²` : "",
        p.planFacts.dimensioned ? "Схемата е оразмерена" : "Схемата НЯМА размери",
        ...p.planFacts.rooms.map((r) => `${r.name}${r.area ? ` ${r.area} m²` : ""}${r.separateEntrance === false ? " (проходна)" : r.separateEntrance ? " (самостоятелен вход)" : ""}`),
      ].filter(Boolean).join("\n"),
    });
  }
  files.forEach((f, i) => {
    out.push({
      id: `F${i + 1}`,
      kind: f.kind === "plan" ? "uploaded_plan" : "uploaded_photo",
      label: `Качен файл от купувача: ${f.kind === "plan" ? "план" : "снимка"} „${f.originalName}“`,
      date: d(f.createdAt),
    });
  });
  out.push({
    id: "B",
    kind: "buyer",
    label: "Данни, въведени от купувача",
    date: d(order.createdAt),
    text: [
      order.declaredAreaNet ? `Посочена използваема площ ${order.declaredAreaNet} m²` : "",
      order.cadastralId ? `Кадастрален идентификатор ${order.cadastralId}` : "",
    ].filter(Boolean).join("\n"),
  });
  for (const [role, party] of [["Инвеститор", p.investor], ["Продавач", p.seller], ["Строител", p.builder]] as const) {
    if (party?.eik && party.registry && party.document && party.linkedToBuilding) {
      out.push({
        id: `C-${role}`,
        kind: "company_record",
        label: `${party.registry}; ${party.document}`,
        date: party.checkedAt ?? d(p.updatedAt),
        text: `${role}: ${party.name}, ЕИК ${party.eik}`,
      });
    }
  }
  return out;
}
