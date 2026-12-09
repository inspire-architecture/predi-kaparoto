import type { Finding, Property, Report } from "../types";
import type { AiReportT, SourceEntry } from "./schema";

const today = () => new Date().toISOString().slice(0, 10);
const VERDICT = /(^|[^\p{L}])(купи|купете|купувай|не\s+купувай|не\s+купувайте|откажи\s+се|сделката\s+е\s+(сигурна|безопасна))([^\p{L}]|$)/iu;
const SPECULATIVE = /(преустрой|скрит[иа]?\s+дефект|може\s+да\s+се\s+премахне\s+стена|носеща\s+стена)/iu;
const OWNERSHIP_CLAIM = /(собственик|ипотек|възбран|тежест|право\s+на\s+продажба|искова\s+молба)/iu;

function numbersIn(s: string) {
  return [...s.matchAll(/(\d+(?:[.,]\d+)?)\s*(m²|м²|m2|кв\.?\s*м)/giu)].map((m) => m[1].replace(",", "."));
}

/**
 * Deterministic rules applied to every report, whatever produced it.
 * They can only lower certainty, never raise it.
 */
export function applyGuards(raw: AiReportT, sources: SourceEntry[], property: Property): Pick<Report, "sections" | "nextAction" | "scopeNotes"> {
  const byId = new Map(sources.map((s) => [s.id, s]));
  const corpus = sources.map((s) => s.text ?? "").join("\n").replace(/,/g, ".");

  const map = (section: "architecture" | "ownership" | "developer") =>
    raw[section].map((f): Finding => {
      const src = byId.get(f.source_id);
      let status = f.status;
      let observed = f.observed;
      if (!src) status = "not_verified";

      if (section === "architecture" && src && (src.kind === "listing" || src.kind === "listing_plan" || src.kind === "buyer")) {
        // Only the claim is checked: observations may contain computed differences.
        const missingNum = numbersIn(f.claim).filter((n) => !corpus.includes(n));
        if (missingNum.length && status !== "not_verified") {
          status = "not_verified";
          observed += ` [Автоматична корекция: стойност ${missingNum.join(", ")} m² не е намерена в източника.]`;
        }
      }
      if (SPECULATIVE.test(f.claim) && status === "confirmed") status = "not_verified";

      // Ownership: no official register check exists in the automated flow.
      if (section === "ownership" || OWNERSHIP_CLAIM.test(f.claim)) {
        if (status !== "not_verified") {
          status = "not_verified";
          observed += " [Без официална справка от Имотния регистър това не може да се потвърди.]";
        }
      }
      // Developer: only with EIK + registry + document + explicit link to the building.
      if (section === "developer" && status === "confirmed") {
        const party = [property.investor, property.builder, property.seller].find(
          (p) => p && p.eik && p.registry && p.document && p.linkedToBuilding && src?.kind === "company_record",
        );
        if (!party) status = "not_verified";
      }
      return {
        claim: f.claim,
        observed,
        sourceRef: { label: src?.label ?? "Без установен източник", page: f.source_page ?? undefined },
        date: src?.date ?? today(),
        status,
        nextCheck: f.next_check,
      };
    });

  const sections = { architecture: map("architecture"), ownership: map("ownership"), developer: map("developer") };

  // Mandatory baseline findings so a section is never silently empty.
  const registryRef = { label: "Няма официална справка (Имотен регистър)" };
  const need = (cond: boolean, f: Finding) => (cond ? [f] : []);
  sections.ownership = [
    ...sections.ownership,
    ...need(!sections.ownership.some((f) => /собственик/i.test(f.claim)), {
      claim: "Кой е собственик и има ли право да продаде",
      observed: "Обява, адрес и кадастрални данни не доказват собственост или право на продажба.",
      sourceRef: registryRef, date: today(), status: "not_verified",
      nextCheck: "Проверка на собствеността от адвокат (отделна заявка)",
    }),
    ...need(!sections.ownership.some((f) => /ипотек|възбран|тежест/i.test(f.claim)), {
      claim: "Ипотеки, възбрани и други тежести",
      observed: "Липсата на информация в обявата не означава липса на тежести.",
      sourceRef: registryRef, date: today(), status: "not_verified",
      nextCheck: "Справка по партида на имота от адвокат преди капаро",
    }),
  ];
  for (const role of ["продавач", "инвеститор", "строител"] as const) {
    if (!sections.developer.some((f) => f.claim.toLowerCase().includes(role))) {
      sections.developer.push({
        claim: `${role[0].toUpperCase()}${role.slice(1)}: не е установен`,
        observed: "Няма източник, който да свързва конкретно дружество с тази сграда.",
        sourceRef: { label: "Без установен източник" }, date: today(), status: "not_verified",
        nextCheck: `Поискай документ, който посочва ${role}а (напр. разрешение за строеж, договор)`,
      });
    }
  }

  let nextAction = { title: raw.next_action.title, why: raw.next_action.why };
  if (VERDICT.test(nextAction.title) || VERDICT.test(nextAction.why)) {
    nextAction = {
      title: "Поискай оразмерен план и справка за собствеността преди капаро",
      why: "Докладът не дава присъда „купи/не купувай“. Следващата стъпка е да затвориш най-важните непроверени точки.",
    };
  }
  return { sections, nextAction, scopeNotes: raw.scope_notes };
}
