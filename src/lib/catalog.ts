import type { PackageId } from "./types";

/**
 * The three one-off packages for one property. Prices are fixed here with a
 * version; an order stores the version and price it was sold at, so a later
 * price change never rewrites history. Limits cap what an order may cost us.
 */
export const PRICE_VERSION = "2026-12-v1";

export interface PackageDef {
  id: PackageId;
  name: string;
  priceCents: number;
  summary: string;
  includes: string[];
  /** Hard caps for paid provider calls made for one order. */
  limits: { maxAiCalls: number; maxOutputTokens: number; maxCostCents: number };
  stripePriceEnv: "STRIPE_PRICE_BASIC" | "STRIPE_PRICE_PRO" | "STRIPE_PRICE_PREMIUM";
}

export const CATALOG: Record<PackageId, PackageDef> = {
  basic: {
    id: "basic", name: "Basic", priceCents: 1900,
    summary: "Несъответствия в обявата, липсващи данни и конкретни въпроси за оглед.",
    includes: ["Обявата срещу плана и описанието", "Какво липсва и как да го поискаш", "Въпроси за огледа"],
    limits: { maxAiCalls: 1, maxOutputTokens: 4000, maxCostCents: 150 },
    stripePriceEnv: "STRIPE_PRICE_BASIC",
  },
  pro: {
    id: "pro", name: "Pro", priceCents: 4900,
    summary: "Basic плюс функционален анализ по план, диапазон за ремонт, общ бюджет и аргументи за преговори.",
    includes: ["Всичко от Basic", "Функционален анализ по плана", "Диапазон на разходите за ремонт с допусканията", "Общ бюджет с таксите по сделката", "Аргументи за преговори, само от установени факти"],
    limits: { maxAiCalls: 2, maxOutputTokens: 8000, maxCostCents: 400 },
    stripePriceEnv: "STRIPE_PRICE_PRO",
  },
  premium: {
    id: "premium", name: "Premium", priceCents: 14900,
    summary: "Pro плюс персонален преглед и писмено становище от архитект.",
    includes: ["Всичко от Pro", "Преглед от архитект", "Писмено становище", "Докладът се публикува след одобрение от архитекта"],
    limits: { maxAiCalls: 2, maxOutputTokens: 8000, maxCostCents: 400 },
    stripePriceEnv: "STRIPE_PRICE_PREMIUM",
  },
};

export const PACKAGE_IDS = Object.keys(CATALOG) as PackageId[];
export const isPackageId = (x: unknown): x is PackageId => typeof x === "string" && x in CATALOG;
export const eurLabel = (cents: number) => `${(cents / 100).toFixed(0)} €`;
