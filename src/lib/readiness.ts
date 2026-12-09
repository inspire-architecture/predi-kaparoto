import type { BuyerNeeds, Property, Readiness, StoredFile } from "./types";

/**
 * Decides, before payment, whether the material is enough for a useful report.
 * Blocking gaps ask for one concrete document or measurement each.
 */
export function assessReadiness(input: {
  property: Property;
  files: Pick<StoredFile, "kind" | "mime">[];
  needs: BuyerNeeds;
  cadastralId: string | null;
  declaredAreaNet: number | null;
}): Readiness {
  const { property, files, needs, cadastralId, declaredAreaNet } = input;
  const missing: Readiness["missing"] = [];
  const limitations: string[] = [];
  const uploadedPlans = files.filter((f) => f.kind === "plan").length;
  const photos = files.filter((f) => f.kind === "photo").length;

  if (!property.hasPlan && uploadedPlans === 0) {
    missing.push({
      code: "plan",
      ask: "Качи план или схема на апартамента (снимка или PDF). Ако нямаш, поискай от продавача оразмерен архитектурен план или схема от кадастъра — без тях не можем да сравним разпределението с обявата.",
    });
  }
  const area = property.areaNet ?? declaredAreaNet ?? property.planFacts?.totalNetArea ?? null;
  if (area === null) {
    missing.push({
      code: "area_net",
      ask: "Посочи използваемата площ в m² (от обявата или от продавача). Общата площ с идеални части не е достатъчна за сравнение с плана.",
    });
  }
  const hasNeeds = needs.mustHave.length > 0 || needs.notes.trim().length >= 10;
  if (!hasNeeds) {
    missing.push({
      code: "needs",
      ask: "Опиши поне едно конкретно изискване (например „2 отделни спални“ или „място за бюро“), за да проверим имота спрямо него, а не по принцип.",
    });
  }

  if (!cadastralId && !property.cadastralId) {
    limitations.push("Без кадастрален идентификатор кадастралните данни остават „не е проверено“. Можеш да го поискаш от продавача.");
  }
  if (property.hasPlan && property.planFacts && !property.planFacts.dimensioned && uploadedPlans === 0) {
    limitations.push("Схемата в обявата няма размери на помещенията — площите им няма да бъдат потвърдени.");
  }
  if (photos === 0) limitations.push("Без снимки не коментираме видимото състояние.");
  limitations.push("Собственост и тежести: без официална справка от Имотния регистър тази секция остава „не е проверено“.");

  return { ready: missing.length === 0, missing, limitations, checkedAt: new Date().toISOString() };
}
