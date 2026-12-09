import type { BuyerNeeds, Listing, Property, StoredFile } from "../types";
import type { AiReportT, SourceEntry } from "./schema";

type F = AiReportT["architecture"][number];
const fmt = (n: number) => n.toLocaleString("bg-BG", { maximumFractionDigits: 1 });

/**
 * Rule-based analysis for local demo mode (no AI). It only states what is in
 * the structured data or plan fixture; uploaded files are acknowledged but
 * not read. Output passes through the same guards as the AI path.
 */
export function demoAnalyze(p: Property, listings: Listing[], files: StoredFile[], needs: BuyerNeeds, cat: SourceEntry[], declaredArea: number | null): AiReportT {
  const arch: F[] = [];
  const L1 = cat.find((c) => c.kind === "listing")?.id ?? "NONE";
  const plan = p.planFacts;
  const uploadedPlans = cat.filter((c) => c.kind === "uploaded_plan");
  const listingArea = p.areaNet ?? declaredArea;
  const areaSrc = p.areaNet !== null ? L1 : "B";
  let areaDiscrepancy = false;
  let passage = false;

  if (plan?.totalNetArea && listingArea) {
    const diff = listingArea - plan.totalNetArea;
    const pct = Math.abs(diff) / plan.totalNetArea;
    if (pct > 0.02) {
      areaDiscrepancy = true;
      arch.push({
        claim: `Използваемата площ е посочена като ${fmt(listingArea)} m²`,
        observed: `Сумата на помещенията в схемата е ${fmt(plan.totalNetArea)} m² — разлика ${fmt(Math.abs(diff))} m² (${fmt(pct * 100)}%).`,
        source_id: "PL", source_page: "1", status: "discrepancy",
        next_check: "Поискай от продавача оразмерен план или схема от кадастъра и сравни площите преди оглед",
      });
    } else {
      arch.push({
        claim: `Използваемата площ ${fmt(listingArea)} m² съответства на схемата`,
        observed: `Сумата на помещенията в схемата е ${fmt(plan.totalNetArea)} m².`,
        source_id: "PL", source_page: "1", status: "confirmed",
        next_check: "Сравни със схемата от кадастъра, когато имаш идентификатор",
      });
    }
  } else if (listingArea) {
    arch.push({
      claim: `Използваемата площ е посочена като ${fmt(listingArea)} m²`,
      observed: "Няма схема с площи, с която да сравним.", source_id: areaSrc, source_page: null, status: "not_verified",
      next_check: "Поискай оразмерен план",
    });
  }

  if (plan) {
    const bedrooms = plan.rooms.filter((r) => /спалня/i.test(r.name) && r.separateEntrance !== false);
    const through = plan.rooms.filter((r) => r.separateEntrance === false);
    arch.push({
      claim: `Отделни спални по схемата: ${bedrooms.length}`,
      observed: `В схемата: ${plan.rooms.map((r) => r.name + (r.area ? ` (${fmt(r.area)} m²)` : "")).join(", ")}.`,
      source_id: "PL", source_page: "1", status: plan.dimensioned || bedrooms.length > 0 ? "confirmed" : "not_verified",
      next_check: "Провери на оглед дали вратите и прозорците съответстват на схемата",
    });
    if (through.length) {
      passage = true;
      arch.push({
        claim: `Стаята „${through[0].name}“ няма самостоятелен вход`,
        observed: "По схемата достъпът е през дневната. Обявата представя имота като тристаен.",
        source_id: "PL", source_page: "1", status: "discrepancy",
        next_check: "Ако ти трябва отделна спалня, попитай архитект дали е възможен отделен вход — не го приемай за даденост",
      });
    }
    if (!plan.dimensioned) {
      arch.push({
        claim: "Размерите на помещенията не могат да бъдат потвърдени",
        observed: "Схемата в обявата показва разпределение без размери.",
        source_id: "PL", source_page: "1", status: "not_verified",
        next_check: "Поискай оразмерен план",
      });
    }
  }
  for (const up of uploadedPlans) {
    arch.push({
      claim: "Качен е допълнителен план",
      observed: "В демо режим съдържанието на качените файлове не се разчита автоматично; размери от него не са използвани.",
      source_id: up.id, source_page: null, status: "not_verified",
      next_check: "При реален анализ планът се сравнява с обявата; или заяви преглед от архитект",
    });
  }
  arch.push({
    claim: "Предназначение на обекта (жилище) по кадастъра",
    observed: p.cadastralId || cat.find((c) => c.id === "B")?.text?.includes("Кадастрален")
      ? "Идентификаторът е посочен, но в този доклад не е правена справка в кадастъра."
      : "Няма кадастрален идентификатор.",
    source_id: "B", source_page: null, status: "not_verified",
    next_check: "Направи справка по идентификатора в КАИС или я поискай с проверката от адвокат",
  });

  const allNeeds = [...needs.mustHave, ...needs.niceToHave];
  for (const n of allNeeds) {
    const lower = n.toLowerCase();
    if (/спалн/.test(lower) && plan) {
      const want = Number(lower.match(/\d/)?.[0] ?? (/две|2/.test(lower) ? 2 : 1));
      const have = plan.rooms.filter((r) => /спалня/i.test(r.name) && r.separateEntrance !== false).length;
      arch.push({
        claim: `Твое изискване: „${n}“`,
        observed: `Схемата показва ${have} отделни спални.`,
        source_id: "PL", source_page: "1", status: have >= want ? "confirmed" : "discrepancy",
        next_check: have >= want ? "Провери на оглед" : "Обсъди с архитект дали разпределението може да покрие изискването",
      });
    } else if (/тераса|балкон/.test(lower) && plan) {
      const has = plan.rooms.some((r) => /тераса|балкон/i.test(r.name));
      arch.push({
        claim: `Твое изискване: „${n}“`, observed: has ? "В схемата има тераса." : "В схемата не е отбелязана тераса.",
        source_id: "PL", source_page: "1", status: has ? "confirmed" : "discrepancy", next_check: "Провери на оглед",
      });
    } else {
      arch.push({
        claim: `Твое изискване: „${n}“`, observed: "Не може да се провери автоматично от наличните данни.",
        source_id: "NONE", source_page: null, status: "not_verified", next_check: "Провери на оглед или с архитект",
      });
    }
  }

  const dev: F[] = [];
  for (const [role, party, cid] of [["Продавач", p.seller, "C-Продавач"], ["Инвеститор", p.investor, "C-Инвеститор"], ["Строител", p.builder, "C-Строител"]] as const) {
    if (!party) continue;
    const linked = party.eik && party.registry && party.document && party.linkedToBuilding;
    dev.push({
      claim: `${role}: ${party.name}`,
      observed: linked
        ? `ЕИК ${party.eik}; ${party.registry}; ${party.document}; проверено ${party.checkedAt}.`
        : "Посочен в обявата, но няма документ, който да го свързва с тази сграда.",
      source_id: linked ? cid : L1, source_page: null, status: linked ? "confirmed" : "not_verified",
      next_check: linked ? "Провери дали има Акт 16 и кой е подписал договора" : `Поискай документ, който посочва ${role.toLowerCase()}а`,
    });
  }

  const active = listings.filter((l) => l.status === "active");
  const notes: string[] = [];
  if (active.length > 1) {
    const ps = active.map((l) => l.priceEur).sort((a, b) => a - b);
    notes.push(`Имотът е обявен от ${active.length} източника с различни цени (${ps.map((x) => `${x.toLocaleString("bg-BG")} €`).join(" и ")}). Обявената цена не е цена на сделка.`);
  }
  if (listings.some((l) => l.status === "removed")) notes.push("Поне една обява е свалена. Това не означава, че имотът е продаден.");
  notes.push("Демо анализ по правила, без AI. Качените файлове не са разчетени автоматично.");

  let next = { title: "Заяви проверка на собствеността от адвокат преди капаро", why: "Архитектурната част няма сериозни разминавания; най-голямата непроверена точка е собствеността и тежестите." };
  if (!plan || !plan.dimensioned || areaDiscrepancy) next = { title: "Поискай оразмерен план преди оглед", why: areaDiscrepancy ? "Площта в обявата се разминава със схемата; оразмерен план ще покаже коя стойност е вярна." : "Без размери не може да се прецени дали помещенията отговарят на нуждите ти." };
  if (passage) next = { title: "Изясни отделния вход на втората стая преди оглед", why: "По схемата стаята е проходна, а ти търсиш отделна спалня. Попитай продавача за план и евентуално архитект." };

  return { architecture: arch, ownership: [], developer: dev, scope_notes: notes, next_action: next };
}
