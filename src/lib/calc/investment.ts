import { BG_SOFIA, notaryFeeEur } from "./rules-bg";

/** Deterministic total-investment calculation. No AI, no rounding until display. */
export interface InvestmentInput {
  priceEur: number;
  taxAssessmentEur?: number | null;   // данъчна оценка; base is the higher of the two
  commissionPct: number;               // agency commission paid by the buyer
  commissionVatPct: number;            // 0 if the quoted commission already includes VAT
  localTaxPct: number;
  notaryVatPct: number;
  legalEur: number;                    // lawyer, if any
  loanEur: number;                     // mortgage amount (for information and bank fees)
  bankFeesEur: number;                 // valuation, processing, mortgage notary — as quoted by the bank
  renovationEur: number;
  furnishingEur: number;               // furniture and appliances
  movingEur: number;
  contingencyPct: number;              // applied to renovation + furnishing only
  budgetEur?: number | null;           // maximum total investment
}

export interface InvestmentLine { key: string; label: string; eur: number; group: "purchase" | "fees" | "finance" | "home" }
export interface InvestmentResult {
  lines: InvestmentLine[];
  feesEur: number;
  totalEur: number;
  feesPctOfPrice: number;
  cashNeededEur: number;               // total minus loan
  budget: null | { budgetEur: number; diffEur: number; fits: boolean };
}

const pos = (n: number | null | undefined) => (Number.isFinite(n) && (n as number) > 0 ? (n as number) : 0);

export function calcInvestment(i: InvestmentInput): InvestmentResult {
  const price = pos(i.priceEur);
  const base = Math.max(price, pos(i.taxAssessmentEur));
  const commission = price * pos(i.commissionPct) / 100;
  const commissionVat = commission * pos(i.commissionVatPct) / 100;
  const notary = notaryFeeEur(base);
  const notaryVat = notary * pos(i.notaryVatPct) / 100;
  const registry = price > 0 ? Math.max(price * BG_SOFIA.defaults.registryPct / 100, BG_SOFIA.defaults.registryMinEur) : 0;
  const localTax = base * pos(i.localTaxPct) / 100;
  const home = pos(i.renovationEur) + pos(i.furnishingEur);
  const contingency = home * pos(i.contingencyPct) / 100;

  const lines: InvestmentLine[] = [
    { key: "price", label: "Цена на имота", eur: price, group: "purchase" },
    { key: "commission", label: "Комисиона на агенция", eur: commission + commissionVat, group: "fees" },
    { key: "localTax", label: "Местен данък при придобиване", eur: localTax, group: "fees" },
    { key: "notary", label: "Нотариална такса (с ДДС)", eur: notary + notaryVat, group: "fees" },
    { key: "registry", label: "Вписване в Имотния регистър", eur: registry, group: "fees" },
    { key: "legal", label: "Адвокат", eur: pos(i.legalEur), group: "fees" },
    { key: "bank", label: "Банкови разходи по кредита", eur: pos(i.bankFeesEur), group: "finance" },
    { key: "renovation", label: "Ремонт и довършване", eur: pos(i.renovationEur), group: "home" },
    { key: "furnishing", label: "Обзавеждане и уреди", eur: pos(i.furnishingEur), group: "home" },
    { key: "contingency", label: "Резерв за непредвидени", eur: contingency, group: "home" },
    { key: "moving", label: "Преместване", eur: pos(i.movingEur), group: "home" },
  ];
  const total = lines.reduce((s, l) => s + l.eur, 0);
  const fees = lines.filter((l) => l.group === "fees" || l.group === "finance").reduce((s, l) => s + l.eur, 0);
  const budgetEur = pos(i.budgetEur);
  return {
    lines,
    feesEur: fees,
    totalEur: total,
    feesPctOfPrice: price ? (fees / price) * 100 : 0,
    cashNeededEur: Math.max(0, total - Math.min(pos(i.loanEur), total)),
    budget: budgetEur ? { budgetEur, diffEur: budgetEur - total, fits: total <= budgetEur } : null,
  };
}
