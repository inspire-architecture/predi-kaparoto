import { calcInvestment } from "../calc/investment";
import { BG_SOFIA } from "../calc/rules-bg";
import { LEVELS, defaultRows, totals, type Level } from "../calc/renovation";
import type { Listing, Order, PackageId, Property, Report, ReportExtras } from "../types";

/**
 * Deterministic parts of the report: missing data, viewing questions and, for
 * Pro and Premium, ranges for renovation and the total budget. Built only from
 * the order's own facts and findings. Nothing here guesses defects, deals or
 * documents; every range carries the assumptions it rests on.
 */
export function buildExtras(pkg: PackageId, order: Order, property: Property, listings: Listing[], sections: Report["sections"]): ReportExtras {
  const all = Object.values(sections).flat();
  const missing: string[] = [];
  const area = property.areaNet ?? order.declaredAreaNet;
  if (!area) missing.push("Използваема площ — не е посочена.");
  if (!property.hasPlan && !order.fileIds.length) missing.push("План или схема с размери.");
  if (property.floor === null) missing.push("Етаж.");
  if (property.yearBuilt === null) missing.push("Година на строеж.");
  if (!property.cadastralId && !order.cadastralId) missing.push("Кадастрален идентификатор — нужен за справка от адвокат.");
  missing.push("Справка за собственост и тежести — не се прави в този доклад.");

  const q = new Set<string>();
  for (const f of all) {
    if (f.status === "discrepancy") q.add(`Защо има разминаване: ${f.claim}?`);
    if (f.status === "not_verified" && q.size < 12) q.add(`Може ли да се покаже документ за: ${f.claim}?`);
  }
  q.add("Какво точно влиза в цената (мазе, паркомясто, обзавеждане)?");
  q.add("Има ли неплатени сметки или задължения към етажната собственост?");
  if (property.condition === "акт 14" || property.condition === "акт 15") q.add("Какъв е срокът за Акт 16 и какви са неустойките при закъснение?");
  for (const m of order.needs.mustHave) q.add(`Как имотът покрива „${m}“? Провери на място.`);
  const extras: ReportExtras = { missing, viewingQuestions: [...q].slice(0, 14) };
  if (pkg === "basic") return extras;

  const price = Math.min(...listings.filter((l) => l.status === "active").map((l) => l.priceEur), Infinity);
  const ctx = order.context;
  const level: Level | null = ctx?.renovation && ctx.renovation !== "none" ? ctx.renovation : ctx?.renovation === "none" ? null
    : property.condition === "акт 14" || property.condition === "акт 15" || property.condition === "акт 16" ? "new_finish" : property.condition === "за ремонт" ? "complete" : null;
  let renoMid = 0;
  if (area && level) {
    const t = totals(defaultRows({ areaM2: area, level, kitchen: true, furnish: false, design: false, contingencyPct: 10 }), 10);
    renoMid = t.mid;
    extras.renovation = {
      level: LEVELS.find((l) => l.id === level)!.label, areaM2: area, lowEur: Math.round(t.low), midEur: Math.round(t.mid), highEur: Math.round(t.high),
      assumptions: [
        ctx?.renovation ? "Видът ремонт е посочен от теб." : "Видът ремонт е приет по състоянието от обявата — ти не си посочил(а).",
        "Количествата са по използваемата площ, не по оглед на място.",
        "Цените са диапазони от публични ценоразписи в София и наши допускания; включена кухня и 10% резерв, без мебели.",
        "Не е оферта. Състоянието на инсталациите не е проверявано.",
      ],
    };
  }
  if (Number.isFinite(price)) {
    const r = calcInvestment({ priceEur: price, commissionPct: 0, commissionVatPct: 0, localTaxPct: BG_SOFIA.defaults.localTaxPct, notaryVatPct: BG_SOFIA.defaults.notaryVatPct, legalEur: 0, loanEur: 0, bankFeesEur: 0, renovationEur: renoMid, furnishingEur: 0, movingEur: 0, contingencyPct: 0, budgetEur: ctx?.totalBudgetEur ?? null });
    extras.budget = {
      totalEur: Math.round(r.totalEur), feesEur: Math.round(r.feesEur), budgetEur: ctx?.totalBudgetEur ?? null, fits: r.budget ? r.budget.fits : null,
      assumptions: [
        "Цената е обявената, не цена на сделка.",
        "Местен данък 3% и нотариална такса по тарифата, с ДДС; без комисиона, адвокат и банкови разходи — добави ги в калкулатора.",
        renoMid ? "Ремонтът е очакваната стойност от диапазона по-горе." : "Без ремонт — няма достатъчно данни за оценка.",
        ctx?.totalBudgetEur ? "Бюджетът е посоченият от теб." : "Не си посочил(а) общ бюджет.",
      ],
    };
  }
  const neg: string[] = [];
  for (const f of all) if (f.status === "discrepancy") neg.push(`Разминаване, установено от източниците: ${f.claim} — ${f.observed}`);
  for (const l of listings) for (const h of l.history ?? []) if (h.field === "priceEur" && typeof h.from === "number" && typeof h.to === "number" && h.to < h.from) neg.push(`Обявената цена вече е намалявана: от ${h.from.toLocaleString("bg-BG")} € на ${h.to.toLocaleString("bg-BG")} € (${h.at.slice(0, 10)}).`);
  if (extras.renovation) neg.push(`Очакван разход за ремонт ${extras.renovation.lowEur.toLocaleString("bg-BG")}–${extras.renovation.highEur.toLocaleString("bg-BG")} € (ориентир с допускания, не оферта).`);
  if (missing.length > 1) neg.push("Липсващи документи и данни — поискай ги преди да обсъждаш цена.");
  extras.negotiation = neg.length ? neg : ["Няма установени факти, които да подкрепят искане за по-ниска цена. Не измисляме аргументи."];
  return extras;
}
