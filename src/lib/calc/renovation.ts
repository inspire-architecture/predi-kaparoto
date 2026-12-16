/**
 * Renovation and furnishing estimator (Sofia). Deterministic: quantities ×
 * unit prices, in three scenarios. Every price row says where it comes from
 * and whether it is a market range or our own assumption. The buyer can edit
 * every quantity and unit price.
 */
export type Level = "cosmetic" | "partial" | "complete" | "new_finish" | "premium" | "luxury";
export type PriceStatus = "market_summary" | "assumption";
export const PRICE_STATUS_LABEL: Record<PriceStatus, string> = {
  market_summary: "пазарен диапазон (публични ценоразписи) — провери",
  assumption: "допускане на платформата",
};

export const LEVELS: { id: Level; label: string; hint: string }[] = [
  { id: "new_finish", label: "Ново строителство — довършване", hint: "Жилище на шпакловка и замазка, стандартни материали" },
  { id: "premium", label: "Ново строителство — по-висок клас", hint: "Шпакловка и замазка, по-скъпи материали" },
  { id: "cosmetic", label: "Козметичен ремонт", hint: "Боя, дребни поправки, без инсталации" },
  { id: "partial", label: "Частичен ремонт", hint: "Някои помещения или само баня и кухня" },
  { id: "complete", label: "Пълен ремонт", hint: "Стар апартамент, нови инсталации" },
  { id: "luxury", label: "Луксозен интериор", hint: "Пълен ремонт, висок клас материали" },
];

export interface PriceRef { low: number; mid: number; high: number; source: string; date: string; status: PriceStatus }

/** Works per m² of net area, by level (labour + materials, no kitchen furniture, no furniture). */
export const WORKS_PER_M2: Record<Level, PriceRef> = {
  new_finish: { low: 120, mid: 185, high: 250, source: "Luxremont, Daibau — „до ключ“ от шпакловка и замазка", date: "2026", status: "market_summary" },
  premium: { low: 300, mid: 350, high: 400, source: "Luxremont — по-висок клас", date: "2026", status: "market_summary" },
  complete: { low: 280, mid: 390, high: 500, source: "Remontfix — основен ремонт, средни материали", date: "2026-10", status: "market_summary" },
  luxury: { low: 450, mid: 575, high: 700, source: "Remontfix — висок клас", date: "2026-10", status: "market_summary" },
  partial: { low: 140, mid: 195, high: 250, source: "Половината от пълния ремонт", date: "2026", status: "assumption" },
  cosmetic: { low: 25, mid: 45, high: 70, source: "Шпакловка и боя, дребни поправки", date: "2026", status: "assumption" },
};

/** How the works total splits into trades. Our assumption — it only spreads the total, it adds nothing. */
const SPLIT: Record<"new" | "renovation" | "cosmetic", Record<string, number>> = {
  new: { construction: 0.08, electrical: 0.12, plumbing: 0.06, heating: 0.1, flooring: 0.18, walls: 0.12, ceilings: 0.06, bathrooms: 0.2, doors: 0.08 },
  renovation: { demolition: 0.07, construction: 0.1, electrical: 0.13, plumbing: 0.08, heating: 0.08, flooring: 0.15, walls: 0.1, ceilings: 0.05, bathrooms: 0.16, doors: 0.08 },
  cosmetic: { walls: 0.6, ceilings: 0.2, flooring: 0.1, construction: 0.1 },
};
const splitFor = (l: Level) => (l === "cosmetic" ? SPLIT.cosmetic : l === "new_finish" || l === "premium" ? SPLIT.new : SPLIT.renovation);

export const TRADE_LABEL: Record<string, string> = {
  demolition: "Демонтаж", construction: "Строителни работи", electrical: "Електроинсталация", plumbing: "ВиК",
  heating: "Отопление и климатизация", flooring: "Подови настилки", walls: "Стени", ceilings: "Тавани",
  bathrooms: "Бани", doors: "Интериорни врати",
};

export interface EstimateRow {
  key: string;
  label: string;
  group: "works" | "fitout" | "services";
  unit: string;
  qty: number;
  low: number; mid: number; high: number;   // per unit
  source: string;
  status: PriceStatus;
}

export interface EstimateInput { areaM2: number; level: Level; kitchen: boolean; furnish: boolean; design: boolean; contingencyPct: number }

/** Build the default rows; the UI lets the buyer edit qty and unit prices afterwards. */
export function defaultRows(i: EstimateInput): EstimateRow[] {
  const a = Math.max(0, i.areaM2);
  const w = WORKS_PER_M2[i.level];
  const premium = i.level === "premium" || i.level === "luxury";
  const rows: EstimateRow[] = Object.entries(splitFor(i.level)).map(([k, share]) => ({
    key: k, label: TRADE_LABEL[k], group: "works", unit: "m²", qty: a,
    low: w.low * share, mid: w.mid * share, high: w.high * share,
    source: `Общо за m²: ${w.source}. Делът на всеки вид работа е наше допускане`, status: w.status,
  }));
  if (i.kitchen && i.level !== "cosmetic") {
    rows.push(premium
      ? { key: "kitchen", label: "Кухня (шкафове, плот)", group: "fitout", unit: "бр.", qty: 1, low: 10000, mid: 12500, high: 15000, source: "Публични цени на кухни по поръчка, по-висок клас", status: "market_summary" }
      : { key: "kitchen", label: "Кухня (шкафове, плот)", group: "fitout", unit: "бр.", qty: 1, low: 3500, mid: 5750, high: 8000, source: "Публични цени на кухни по поръчка, стандарт", status: "market_summary" });
  }
  if (i.furnish) {
    const f = premium ? [180, 260, 380] : [80, 130, 200];
    rows.push({ key: "custom_furniture", label: "Мебели по поръчка (гардероби)", group: "fitout", unit: "m²", qty: a, low: f[0] * 0.35, mid: f[1] * 0.35, high: f[2] * 0.35, source: "Ориентир на платформата", status: "assumption" });
    rows.push({ key: "furniture", label: "Мебели (свободно стоящи)", group: "fitout", unit: "m²", qty: a, low: f[0] * 0.4, mid: f[1] * 0.4, high: f[2] * 0.4, source: "Ориентир на платформата", status: "assumption" });
    rows.push({ key: "appliances", label: "Домакински уреди", group: "fitout", unit: "компл.", qty: 1, low: 2500, mid: 4000, high: 7000, source: "Ориентир на платформата", status: "assumption" });
    rows.push({ key: "lighting", label: "Осветление", group: "fitout", unit: "m²", qty: a, low: 10, mid: 20, high: 40, source: "Ориентир на платформата", status: "assumption" });
  }
  if (i.design) {
    rows.push({ key: "design", label: "Интериорен проект", group: "services", unit: "m²", qty: a, low: 20, mid: 32, high: 45, source: "Публични ценоразписи на студиа в София", status: "market_summary" });
  }
  return rows;
}

export interface EstimateTotals { low: number; mid: number; high: number; worksMid: number; fitoutMid: number; contingency: { low: number; mid: number; high: number } }

export function totals(rows: EstimateRow[], contingencyPct: number): EstimateTotals {
  const sum = (k: "low" | "mid" | "high", g?: EstimateRow["group"]) => rows.filter((r) => !g || r.group === g).reduce((s, r) => s + Math.max(0, r.qty) * Math.max(0, r[k]), 0);
  const c = Math.max(0, contingencyPct) / 100;
  const base = { low: sum("low"), mid: sum("mid"), high: sum("high") };
  const contingency = { low: base.low * c, mid: base.mid * c, high: base.high * c };
  return {
    low: base.low + contingency.low, mid: base.mid + contingency.mid, high: base.high + contingency.high,
    worksMid: sum("mid", "works") + sum("mid", "services"), fitoutMid: sum("mid", "fitout"), contingency,
  };
}

/** CSV that Excel opens (semicolon, UTF-8 BOM, comma decimals as Bulgarian Excel expects). */
export function toCsv(rows: EstimateRow[], t: EstimateTotals): string {
  const n = (x: number) => (Math.round(x * 100) / 100).toString().replace(".", ",");
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const out = [["Позиция", "Мярка", "Количество", "Ед. цена ниска", "Ед. цена очаквана", "Ед. цена висока", "Общо очаквано", "Източник", "Статус"].map(esc).join(";")];
  for (const r of rows) out.push([esc(r.label), esc(r.unit), n(r.qty), n(r.low), n(r.mid), n(r.high), n(r.qty * r.mid), esc(r.source), esc(PRICE_STATUS_LABEL[r.status])].join(";"));
  out.push([esc("Резерв"), "", "", n(t.contingency.low), n(t.contingency.mid), n(t.contingency.high), n(t.contingency.mid), "", ""].join(";"));
  out.push([esc("ОБЩО"), "", "", n(t.low), n(t.mid), n(t.high), n(t.mid), "", ""].join(";"));
  return "﻿" + out.join("\r\n");
}
