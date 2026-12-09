import { describe, expect, it } from "vitest";
import { demoListings, demoProperties, demoSources } from "@/lib/seed";
import { parseCriteria, search } from "@/lib/search";

const run = (sp: Record<string, string | string[]>) => search(demoProperties, demoListings, demoSources, parseCriteria(sp));

describe("search", () => {
  it("returns all 14 demo properties without filters, one card per property", () => {
    const { results } = run({});
    expect(results).toHaveLength(14);
    const p01 = results.find((r) => r.property.id === "p01")!;
    expect(p01.offers).toHaveLength(2);
    expect(p01.activePriceMin).toBe(184500);
    expect(p01.activePriceMax).toBe(189000);
  });

  it("budget is a must by default and excludes confirmed over-budget properties", () => {
    const { results, excludedByMust } = run({ budget: "150000" });
    expect(results.every((r) => r.activePriceMin === null || r.activePriceMin <= 150000)).toBe(true);
    expect(excludedByMust).toBeGreaterThan(0);
    expect(results.find((r) => r.property.id === "p09")).toBeUndefined();
  });

  it("missing plan means 'not confirmed', not 'no second bedroom'", () => {
    const { results } = run({ bedrooms: "2", bedrooms_imp: "must" });
    const p07 = results.find((r) => r.property.id === "p07");
    expect(p07).toBeDefined(); // unknown bedrooms are kept
    expect(p07!.unknowns.join(" ")).toMatch(/не е потвърден/);
    // plan shows only 1 separate bedroom → excluded
    expect(results.find((r) => r.property.id === "p06")).toBeUndefined();
    // listing text says 2, no plan → kept but flagged
    const p14 = results.find((r) => r.property.id === "p14")!;
    expect(p14.unknowns.join(" ")).toMatch(/без план/);
  });

  it("nice-to-have filters reorder but never exclude", () => {
    const { results, excludedByMust } = run({ district: "Лозенец", district_imp: "nice" });
    expect(excludedByMust).toBe(0);
    expect(results[0].property.id).toBe("p01");
    expect(results.find((r) => r.property.id === "p05")!.misses.join(" ")).toMatch(/не е в избраните/);
  });

  it("metro distance is used only with credible data", () => {
    const { results } = run({ metro: "500", metro_imp: "must" });
    const ids = results.map((r) => r.property.id);
    expect(ids).toContain("p03"); // 300 m
    expect(ids).not.toContain("p04"); // 1300 m
    expect(ids).toContain("p08"); // no data → unknown, kept
    expect(results.find((r) => r.property.id === "p08")!.unknowns.join(" ")).toMatch(/Няма достоверни данни/);
  });

  it("a removed listing is not reported as sold and sorts after active ones", () => {
    const { results } = run({});
    const p12 = results.find((r) => r.property.id === "p12")!;
    expect(p12.activePriceMin).toBeNull();
    expect(results.indexOf(p12)).toBe(results.length - 1);
  });

  it("ignores unknown districts and conditions in the URL", () => {
    const c = parseCriteria({ district: ["Лозенец", "<script>"], condition: ["нов", "завършен"] });
    expect(c.districts!.value).toEqual(["Лозенец"]);
    expect(c.conditions!.value).toEqual(["завършен"]);
  });
});
