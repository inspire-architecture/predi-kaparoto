/**
 * Internationalisation groundwork. Only Bulgarian ships today; new UI pulls
 * its labels from here so a second locale is a new dictionary, not a rewrite.
 * Jurisdiction rules (taxes, fees) live in lib/calc/rules-*.ts, not here.
 */
export const LOCALES = ["bg"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "bg";

const bg = {
  nav: {
    home: "Начало",
    search: "Търси имот",
    analyze: "Анализирай имот",
    compare: "Сравни имоти",
    calculators: "Калкулатори",
    packages: "Пакети",
    account: "Профил",
    login: "Вход",
    saved: "Запазени",
  },
} as const;

type Dict = typeof bg;
const DICTS: Record<Locale, Dict> = { bg };

export function t(locale: Locale = DEFAULT_LOCALE): Dict {
  return DICTS[locale] ?? DICTS[DEFAULT_LOCALE];
}

export function formatMoney(amount: number, currency = "EUR", locale: Locale = DEFAULT_LOCALE) {
  return new Intl.NumberFormat(locale === "bg" ? "bg-BG" : locale, { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
}
