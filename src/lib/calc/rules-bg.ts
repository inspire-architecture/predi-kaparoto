/**
 * Bulgaria (Sofia) transaction rules. Every rule carries its legal basis, the
 * date it applies from and how sure we are, so the calculator can show it.
 * Amounts in EUR. The lev tariffs are converted at the fixed rate 1.95583.
 * Add another jurisdiction by writing a file with the same shape.
 */
export const BGN_PER_EUR = 1.95583;

export type RuleStatus = "official_text" | "secondary_source" | "assumption";
export const RULE_STATUS_LABEL: Record<RuleStatus, string> = {
  official_text: "по нормативния текст",
  secondary_source: "по вторичен източник — провери",
  assumption: "допускане — промени според твоя случай",
};

export interface RuleInfo { label: string; basis: string; effectiveFrom: string; status: RuleStatus; note?: string }

export const BG_SOFIA = {
  country: "BG",
  city: "Sofia",
  currency: "EUR",
  rules: {
    notary: {
      label: "Нотариална такса",
      basis: "Тарифа за нотариалните такси към ЗННД, чл. 85 (пропорционална такса); основа — по-високото от цената и данъчната оценка",
      effectiveFrom: "2026-01-01 (в евро)",
      status: "secondary_source",
      note: "Сумите в тарифата са в лева; превърнати по фиксирания курс. Нотариусите по ДДС начисляват 20% отгоре. Дребни такси (справки, заверки) не са включени.",
    },
    registry: {
      label: "Вписване в Имотния регистър",
      basis: "Тарифа за държавните такси, събирани от Агенцията по вписванията — 0,1% от цената, минимум 10 лв",
      effectiveFrom: "2026-01-01 (в евро)",
      status: "secondary_source",
    },
    localTax: {
      label: "Местен данък при придобиване (София)",
      basis: "Наредба за местните данъци на Столичния общински съвет — 3%",
      effectiveFrom: "проверявай за текущата година",
      status: "secondary_source",
      note: "Изчислява се върху по-високото от цената и данъчната оценка.",
    },
  } satisfies Record<string, RuleInfo>,
  defaults: {
    localTaxPct: 3,
    notaryVatPct: 20,
    registryPct: 0.1,
    registryMinEur: 10 / BGN_PER_EUR,
  },
} as const;

/** Proportional notary fee (чл. 85), computed in leva and returned in euro, without VAT. */
export function notaryFeeEur(baseEur: number): number {
  const b = Math.max(0, baseEur) * BGN_PER_EUR;
  let fee: number;
  if (b <= 100) fee = 30;
  else if (b <= 1000) fee = 30 + 0.015 * (b - 100);
  else if (b <= 10000) fee = 43.5 + 0.013 * (b - 1000);
  else if (b <= 50000) fee = 160.5 + 0.008 * (b - 10000);
  else if (b <= 100000) fee = 480.5 + 0.005 * (b - 50000);
  else if (b <= 500000) fee = 730.5 + 0.002 * (b - 100000);
  else fee = 1530.5 + 0.001 * (b - 500000);
  return Math.min(fee, 6000) / BGN_PER_EUR;
}
