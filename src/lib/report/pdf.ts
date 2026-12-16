import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { CATALOG } from "../catalog";
import type { Report } from "../types";
import { STATUS_LABEL } from "./schema";

const A4: [number, number] = [595.28, 841.89];
const M = 48;
const BLUE = rgb(0.04, 0.235, 1), INK = rgb(0.07, 0.07, 0.07), SOFT = rgb(0.35, 0.35, 0.33);

/**
 * A4 PDF of a stored report. Pure rendering: it reads what is already in the
 * report and never calls a paid service, so it can be regenerated freely.
 * Montserrat is embedded (subset) for Cyrillic.
 */
export async function renderReportPdf(report: Report, meta: { title: string; orderId: string }): Promise<Uint8Array> {
  const dir = path.join(process.cwd(), "src/assets/fonts");
  const [regBytes, boldBytes] = await Promise.all([fs.readFile(path.join(dir, "Montserrat-Regular.ttf")), fs.readFile(path.join(dir, "Montserrat-Bold.ttf"))]);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const reg = await doc.embedFont(regBytes, { subset: true });
  const bold = await doc.embedFont(boldBytes, { subset: true });
  doc.setTitle(`Анализ на имот — ${meta.title}`);
  doc.setCreationDate(new Date(report.createdAt));

  let page: PDFPage = doc.addPage(A4);
  let y = A4[1] - M;
  const width = A4[0] - 2 * M;
  const clean = (s: string) => s.replace(/[^ -~ -ɏЀ-ӿ‐-‧‰-⁞€№²]/g, " ");
  const wrap = (text: string, font: PDFFont, size: number) => {
    const lines: string[] = [];
    for (const para of clean(text).split("\n")) {
      let line = "";
      for (const w of para.split(/\s+/)) {
        const next = line ? `${line} ${w}` : w;
        if (font.widthOfTextAtSize(next, size) > width && line) { lines.push(line); line = w; } else line = next;
      }
      lines.push(line);
    }
    return lines;
  };
  const put = (text: string, o: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb>; gap?: number } = {}) => {
    const font = o.font ?? reg, size = o.size ?? 10;
    for (const line of wrap(text, font, size)) {
      if (y < M + size) { page = doc.addPage(A4); y = A4[1] - M; }
      page.drawText(line, { x: M, y: y - size, size, font, color: o.color ?? INK });
      y -= size * 1.45;
    }
    y -= o.gap ?? 4;
  };
  const h2 = (t: string) => { y -= 8; put(t.toUpperCase(), { font: bold, size: 11, color: BLUE, gap: 6 }); };
  const bullets = (items: string[]) => items.forEach((i) => put(`•  ${i}`, { gap: 2 }));

  put("Анализ на имот", { font: bold, size: 9, color: BLUE });
  put(meta.title, { font: bold, size: 20, gap: 6 });
  put(`Пакет ${CATALOG[report.package ?? "basic"].name} · версия ${report.version ?? 1} · ${report.createdAt.slice(0, 10)} · поръчка ${meta.orderId}`, { size: 8, color: SOFT });
  put(report.generator === "claude" ? "AI анализ с автоматични проверки." : "Примерен анализ по правила, без AI.", { size: 8, color: SOFT, gap: 10 });

  h2("Следващо действие");
  put(report.nextAction.title, { font: bold, size: 13 });
  put(report.nextAction.why);
  put("Докладът не казва „купи“ или „не купувай“. Решението е твое.", { size: 8, color: SOFT });

  const titles = { architecture: "Архитектура и кадастър", ownership: "Собственост и тежести", developer: "Инвеститор и строител" } as const;
  for (const key of ["architecture", "ownership", "developer"] as const) {
    h2(titles[key]);
    if (!report.sections[key].length) put("Няма констатации.", { color: SOFT });
    for (const f of report.sections[key]) {
      put(f.claim, { font: bold, gap: 1 });
      put(f.observed, { gap: 1 });
      put(`Статус: ${STATUS_LABEL[f.status]} · Източник: ${f.sourceRef.label}${f.sourceRef.page ? `, стр. ${f.sourceRef.page}` : ""} · ${f.date}`, { size: 8, color: SOFT, gap: 1 });
      if (f.nextCheck) put(`Как да се провери: ${f.nextCheck}`, { size: 8, color: SOFT, gap: 8 });
    }
  }
  const x = report.extras;
  if (x) {
    h2("Липсващи данни"); bullets(x.missing);
    h2("Въпроси за огледа"); bullets(x.viewingQuestions);
    const eur = (n: number) => `${n.toLocaleString("bg-BG").replace(/ | /g, " ")} €`;
    if (x.renovation) {
      h2("Ремонт — ориентировъчен диапазон");
      put(`${x.renovation.level}, ${x.renovation.areaM2} m²: от ${eur(x.renovation.lowEur)} до ${eur(x.renovation.highEur)}, очаквано ${eur(x.renovation.midEur)}.`, { font: bold });
      put("Допускания:", { size: 9, color: SOFT, gap: 1 }); bullets(x.renovation.assumptions);
    }
    if (x.budget) {
      h2("Общ бюджет");
      put(`Общо ${eur(x.budget.totalEur)}, от които такси по сделката ${eur(x.budget.feesEur)}.${x.budget.fits === null ? "" : x.budget.fits ? " В рамките на посочения бюджет." : " Над посочения бюджет."}`, { font: bold });
      put("Допускания:", { size: 9, color: SOFT, gap: 1 }); bullets(x.budget.assumptions);
    }
    if (x.negotiation) { h2("Аргументи за преговори"); bullets(x.negotiation); }
    if (x.expertOpinion) {
      h2("Становище от архитект");
      put(x.expertOpinion.text);
      put(`Одобрено от ${x.expertOpinion.approvedBy} на ${x.expertOpinion.approvedAt.slice(0, 10)}.`, { size: 8, color: SOFT });
    }
  }
  h2("Обхват и ограничения"); bullets(report.scopeNotes);
  put("Собствеността и тежестите не са проверявани. Диапазоните са ориентири с посочените допускания, не оферти и не оценка на пазарна стойност.", { size: 8, color: SOFT });
  return doc.save();
}
