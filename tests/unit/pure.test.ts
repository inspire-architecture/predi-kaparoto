import { describe, expect, it } from "vitest";
import { findForbiddenPersonalData, isValidEgn, normalizeCadastralId, suspiciousFileName } from "@/lib/pii";
import { assessReadiness } from "@/lib/readiness";
import { demoProperties } from "@/lib/seed";
import { parseCsv, parseXml } from "@/lib/importer/parse";
import { applyGuards } from "@/lib/report/guards";
import { sniffMime } from "@/lib/uploads";

const needs = { mustHave: ["2 отделни спални"], niceToHave: [], notes: "", architectQuestion: "" };
const P = (id: string) => demoProperties.find((p) => p.id === id)!;

describe("personal data guard", () => {
  it("detects a checksum-valid ЕГН but not a random phone number", () => {
    expect(isValidEgn("7501010010")).toBe(true);
    expect(findForbiddenPersonalData("моето ЕГН е 7501010010")).toMatch(/ЕГН/);
    expect(findForbiddenPersonalData("телефон 0888123456")).toBeNull();
    expect(suspiciousFileName("notarialen_akt.pdf")).toBe(true);
    expect(suspiciousFileName("Нотариален акт.pdf")).toBe(true);
    expect(suspiciousFileName("plan-etazh-4.pdf")).toBe(false);
  });
  it("validates cadastral ids", () => {
    expect(normalizeCadastralId(" 68134.903.1001.1.12 ")).toBe("68134.903.1001.1.12");
    expect(normalizeCadastralId("abc")).toBeNull();
  });
});

describe("readiness before payment", () => {
  it("blocks the property without plan or area and asks for concrete items", () => {
    const r = assessReadiness({ property: P("p07"), files: [], needs, cadastralId: null, declaredAreaNet: null });
    expect(r.ready).toBe(false);
    expect(r.missing.map((m) => m.code).sort()).toEqual(["area_net", "plan"]);
    expect(r.missing.find((m) => m.code === "plan")!.ask).toMatch(/оразмерен/);
  });
  it("becomes ready once a plan and the area are provided", () => {
    const r = assessReadiness({ property: P("p07"), files: [{ kind: "plan", mime: "application/pdf" }], needs, cadastralId: null, declaredAreaNet: 71 });
    expect(r.ready).toBe(true);
    expect(r.limitations.join(" ")).toMatch(/Имотния регистър/);
  });
  it("requires at least one concrete need", () => {
    const r = assessReadiness({ property: P("p01"), files: [], needs: { ...needs, mustHave: [] }, cadastralId: null, declaredAreaNet: null });
    expect(r.missing.map((m) => m.code)).toEqual(["needs"]);
  });
});

describe("file validation by content", () => {
  it("sniffs magic bytes and rejects disguised files", () => {
    expect(sniffMime(new TextEncoder().encode("%PDF-1.7 ..."))).toBe("application/pdf");
    expect(sniffMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffMime(new TextEncoder().encode("<html><script>"))).toBeNull();
  });
});

describe("feed parsing", () => {
  it("parses quoted CSV fields with commas and escaped quotes", () => {
    const rows = parseCsv('external_id,title,price_eur\r\nA1,"Двустаен, ""Витоша""","121 500"\n');
    expect(rows[0]).toEqual({ external_id: "A1", title: 'Двустаен, "Витоша"', price_eur: "121 500" });
  });
  it("parses XML listings", () => {
    const rows = parseXml("<listings><listing><external_id>X</external_id><price_eur>1</price_eur></listing></listings>");
    expect(rows).toEqual([{ external_id: "X", price_eur: "1" }]);
  });
});

describe("report guards", () => {
  const catalog = [
    { id: "L1", kind: "listing" as const, label: "Обява", date: "2026-12-07", text: "Използваема площ 72 m²" },
    { id: "PL", kind: "listing_plan" as const, label: "Схема", date: "2026-12-07", text: "Сума на площите по схемата 68.4 m²" },
  ];
  const f = (o: Partial<Record<string, unknown>>) => ({ claim: "x", observed: "y", source_id: "L1", source_page: null, status: "confirmed" as const, next_check: "z", ...o });

  it("never confirms ownership, invented numbers, unknown sources or verdicts", () => {
    const out = applyGuards({
      architecture: [
        f({ claim: "Спалнята е 15 m²", source_id: "PL" }),
        f({ claim: "Площта е 72 m²" }),
        f({ claim: "Има място", source_id: "XX" }),
        f({ claim: "Възможно е преустройство на кухнята" }),
      ],
      ownership: [f({ claim: "Продавачът е собственик без ипотеки" })],
      developer: [f({ claim: "Инвеститор: Х ООД" })],
      scope_notes: [],
      next_action: { title: "Купи веднага", why: "добра цена" },
    }, catalog, P("p01"));
    const a = out.sections.architecture;
    expect(a[0].status).toBe("not_verified"); // 15 m² not in sources
    expect(a[1].status).toBe("confirmed");
    expect(a[2].status).toBe("not_verified");
    expect(a[3].status).toBe("not_verified");
    expect(out.sections.ownership.every((x) => x.status === "not_verified")).toBe(true);
    expect(out.sections.developer[0].status).toBe("not_verified");
    expect(out.sections.developer.map((d) => d.claim).join(" ")).toMatch(/Строител/);
    expect(out.nextAction.title).not.toMatch(/Купи/);
  });
});
