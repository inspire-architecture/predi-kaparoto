import { describe, expect, it } from "vitest";
import { notaryFeeEur, BGN_PER_EUR } from "@/lib/calc/rules-bg";
import { calcInvestment } from "@/lib/calc/investment";
import { defaultRows, totals, toCsv } from "@/lib/calc/renovation";
import { parseNaturalQuery } from "@/lib/nlSearch";

const base = { priceEur: 150000, commissionPct: 0, commissionVatPct: 0, localTaxPct: 3, notaryVatPct: 20, legalEur: 0, loanEur: 0, bankFeesEur: 0, renovationEur: 0, furnishingEur: 0, movingEur: 0, contingencyPct: 0 };

describe("notary tariff", () => {
  it("follows the proportional brackets and the 6000 лв cap", () => {
    expect(notaryFeeEur(150000) * BGN_PER_EUR).toBeCloseTo(730.5 + 0.002 * (150000 * BGN_PER_EUR - 100000), 6);
    expect(notaryFeeEur(40000 / BGN_PER_EUR) * BGN_PER_EUR).toBeCloseTo(160.5 + 0.008 * 30000, 6);
    expect(notaryFeeEur(10_000_000) * BGN_PER_EUR).toBeCloseTo(6000, 6);
  });
});

describe("total investment", () => {
  it("adds statutory costs without double counting", () => {
    const r = calcInvestment(base);
    const get = (k: string) => r.lines.find((l) => l.key === k)!.eur;
    expect(get("localTax")).toBeCloseTo(4500, 6);
    expect(get("registry")).toBeCloseTo(150, 6);
    expect(get("notary")).toBeCloseTo(notaryFeeEur(150000) * 1.2, 6);
    expect(r.totalEur).toBeCloseTo(150000 + 4500 + 150 + notaryFeeEur(150000) * 1.2, 6);
    expect(r.feesPctOfPrice).toBeGreaterThan(3.4);
    expect(r.feesPctOfPrice).toBeLessThan(3.8);
  });
  it("uses the tax assessment when it is higher, and checks the budget", () => {
    const r = calcInvestment({ ...base, priceEur: 100000, taxAssessmentEur: 120000, budgetEur: 100000 });
    expect(r.lines.find((l) => l.key === "localTax")!.eur).toBeCloseTo(3600, 6);
    expect(r.lines.find((l) => l.key === "registry")!.eur).toBeCloseTo(100, 6); // registry uses the price
    expect(r.budget!.fits).toBe(false);
    expect(r.budget!.diffEur).toBeLessThan(0);
  });
  it("applies contingency to renovation and furnishing only, and the loan reduces cash needed", () => {
    const r = calcInvestment({ ...base, renovationEur: 20000, furnishingEur: 10000, contingencyPct: 10, loanEur: 120000 });
    expect(r.lines.find((l) => l.key === "contingency")!.eur).toBeCloseTo(3000, 6);
    expect(r.cashNeededEur).toBeCloseTo(r.totalEur - 120000, 6);
  });
});

describe("renovation estimate", () => {
  it("splits the works total exactly and orders low <= mid <= high", () => {
    const rows = defaultRows({ areaM2: 70, level: "new_finish", kitchen: false, furnish: false, design: false, contingencyPct: 0 });
    const t = totals(rows, 0);
    expect(t.mid).toBeCloseTo(70 * 185, 6);
    expect(t.low).toBeLessThanOrEqual(t.mid);
    expect(t.mid).toBeLessThanOrEqual(t.high);
  });
  it("adds contingency and exports a CSV with a total", () => {
    const rows = defaultRows({ areaM2: 60, level: "complete", kitchen: true, furnish: true, design: true, contingencyPct: 10 });
    const t = totals(rows, 10);
    expect(t.contingency.mid).toBeCloseTo((t.mid / 1.1) * 0.1, 6);
    const csv = toCsv(rows, t);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("ОБЩО");
  });
});

describe("natural language search", () => {
  it("maps what it can and lists the rest", () => {
    const q = parseNaturalQuery("Търся тристаен апартамент в Лозенец до 250 000 евро, с южно изложение, две спални, гараж, парк наблизо и възможност за обединяване на кухнята с дневната.");
    expect(q.params.budget).toBe("250000");
    expect(q.params.bedrooms).toBe("2");
    expect(q.params.district).toEqual(["Лозенец"]);
    expect(q.notYet).toEqual(expect.arrayContaining(["изложение", "гараж", "парк наблизо", "обединяване на кухня и дневна"]));
  });
  it("reads thousands and metro distance", () => {
    const q = parseNaturalQuery("двустаен до 180 хил, над 60 кв, до 500 м до метро");
    expect(q.params.budget).toBe("180000");
    expect(q.params.area).toBe("60");
    expect(q.params.metro).toBe("500");
  });
});
