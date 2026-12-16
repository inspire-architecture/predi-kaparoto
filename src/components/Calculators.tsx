"use client";
import { useMemo, useState } from "react";
import { calcInvestment, type InvestmentInput } from "@/lib/calc/investment";
import { BG_SOFIA, RULE_STATUS_LABEL } from "@/lib/calc/rules-bg";
import { LEVELS, PRICE_STATUS_LABEL, defaultRows, toCsv, totals, type EstimateRow, type Level } from "@/lib/calc/renovation";

const eur = (n: number) => `${Math.round(n).toLocaleString("bg-BG")} €`;
const L = "mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-faint";

function Num({ id, label, value, onChange, step = 1, suffix, hint }: { id: string; label: string; value: number; onChange: (v: number) => void; step?: number; suffix?: string; hint?: string }) {
  return (
    <div>
      <label className={L} htmlFor={id}>{label}{suffix ? `, ${suffix}` : ""}</label>
      <input id={id} type="number" inputMode="decimal" min={0} step={step} className="field" value={Number.isFinite(value) ? value : 0}
        onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))} />
      {hint && <p className="mt-1 text-xs text-ink-faint">{hint}</p>}
    </div>
  );
}

export function Calculators({ initialPrice, initialArea }: { initialPrice?: number; initialArea?: number }) {
  const [tab, setTab] = useState<"investment" | "renovation">("investment");
  // renovation
  const [area, setArea] = useState(initialArea ?? 65);
  const [level, setLevel] = useState<Level>("new_finish");
  const [kitchen, setKitchen] = useState(true);
  const [furnish, setFurnish] = useState(true);
  const [design, setDesign] = useState(false);
  const [contPct, setContPct] = useState(10);
  const [rows, setRows] = useState<EstimateRow[]>(() => defaultRows({ areaM2: initialArea ?? 65, level: "new_finish", kitchen: true, furnish: true, design: false, contingencyPct: 10 }));
  const rebuild = (patch: Partial<{ area: number; level: Level; kitchen: boolean; furnish: boolean; design: boolean }>) => {
    const next = { area, level, kitchen, furnish, design, ...patch };
    setRows(defaultRows({ areaM2: next.area, level: next.level, kitchen: next.kitchen, furnish: next.furnish, design: next.design, contingencyPct: contPct }));
  };
  const t = useMemo(() => totals(rows, contPct), [rows, contPct]);

  // investment
  const [inv, setInv] = useState<InvestmentInput>({
    priceEur: initialPrice ?? 180000, taxAssessmentEur: 0, commissionPct: 0, commissionVatPct: 20, localTaxPct: BG_SOFIA.defaults.localTaxPct,
    notaryVatPct: BG_SOFIA.defaults.notaryVatPct, legalEur: 0, loanEur: 0, bankFeesEur: 0, renovationEur: 0, furnishingEur: 0, movingEur: 0,
    contingencyPct: 10, budgetEur: 0,
  });
  const set = (k: keyof InvestmentInput) => (v: number) => setInv((x) => ({ ...x, [k]: v }));
  const r = useMemo(() => calcInvestment(inv), [inv]);
  const [imported, setImported] = useState(false);

  const download = () => {
    const blob = new Blob([toCsv(rows, t)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "ocenka-remont.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 border border-line print:hidden" role="tablist">
        {([["investment", "Реална инвестиция"], ["renovation", "Ремонт и обзавеждане"]] as const).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`px-4 py-3 text-sm font-semibold ${tab === k ? "bg-brand text-white" : "bg-surface text-ink-soft hover:text-ink"}`}>{label}</button>
        ))}
      </div>

      {tab === "investment" ? (
        <div className="grid gap-3 lg:grid-cols-[1fr_1.1fr]" data-testid="calc-investment">
          <section className="card space-y-5 bg-surface p-6">
            <h2 className="text-lg font-bold uppercase">Покупка</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Num id="i-price" label="Цена" suffix="€" value={inv.priceEur} onChange={set("priceEur")} step={1000} />
              <Num id="i-tax" label="Данъчна оценка" suffix="€" value={inv.taxAssessmentEur ?? 0} onChange={set("taxAssessmentEur")} step={1000} hint="Ако е по-висока от цената, данъкът и нотариусът се смятат върху нея." />
              <Num id="i-comm" label="Комисиона за купувача" suffix="%" value={inv.commissionPct} onChange={set("commissionPct")} step={0.1} hint="0 при ново строителство без агенция." />
              <Num id="i-commvat" label="ДДС върху комисионата" suffix="%" value={inv.commissionVatPct} onChange={set("commissionVatPct")} hint="0, ако цената на агенцията е с ДДС." />
              <Num id="i-local" label="Местен данък" suffix="%" value={inv.localTaxPct} onChange={set("localTaxPct")} step={0.1} />
              <Num id="i-legal" label="Адвокат" suffix="€" value={inv.legalEur} onChange={set("legalEur")} step={10} />
            </div>
            <h2 className="pt-2 text-lg font-bold uppercase">Кредит</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Num id="i-loan" label="Размер на кредита" suffix="€" value={inv.loanEur} onChange={set("loanEur")} step={1000} />
              <Num id="i-bank" label="Банкови разходи" suffix="€" value={inv.bankFeesEur} onChange={set("bankFeesEur")} step={10} hint="Оценка, такса за отпускане, ипотека — по офертата на банката." />
            </div>
            <h2 className="pt-2 text-lg font-bold uppercase">Нанасяне</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Num id="i-reno" label="Ремонт и довършване" suffix="€" value={inv.renovationEur} onChange={(v) => { setImported(false); set("renovationEur")(v); }} step={500} />
              <Num id="i-furn" label="Обзавеждане и уреди" suffix="€" value={inv.furnishingEur} onChange={(v) => { setImported(false); set("furnishingEur")(v); }} step={500} />
              <Num id="i-cont" label="Резерв" suffix="% от ремонт и обзавеждане" value={inv.contingencyPct} onChange={set("contingencyPct")} hint={imported ? "Резервът вече е в оценката за ремонт — затова е 0." : undefined} />
              <Num id="i-move" label="Преместване" suffix="€" value={inv.movingEur} onChange={set("movingEur")} step={50} />
            </div>
            <button type="button" className="btn-secondary w-full" onClick={() => {
              setInv((x) => ({ ...x, renovationEur: Math.round(t.worksMid * (1 + contPct / 100)), furnishingEur: Math.round(t.fitoutMid * (1 + contPct / 100)), contingencyPct: 0 }));
              setImported(true);
            }}>Пренеси от оценката за ремонт ({eur(t.mid)})</button>
            <Num id="i-budget" label="Максимален общ бюджет" suffix="€" value={inv.budgetEur ?? 0} onChange={set("budgetEur")} step={1000} />
          </section>

          <section className="space-y-3">
            <div className="bg-brand p-6 text-white" data-testid="investment-total">
              <p className="text-sm font-semibold">Реална инвестиция</p>
              <p className="mt-3 text-5xl font-light leading-none tracking-[-0.04em]">{eur(r.totalEur)}</p>
              <p className="mt-3 text-sm text-white/85">Разходи по сделката и кредита: {eur(r.feesEur)} ({r.feesPctOfPrice.toLocaleString("bg-BG", { maximumFractionDigits: 1 })}% от цената). Собствени средства: {eur(r.cashNeededEur)}.</p>
              {r.budget && (
                <p className={`mt-4 inline-block px-3 py-1.5 text-sm font-semibold ${r.budget.fits ? "bg-white text-brand" : "bg-amber-soft text-amber"}`} data-testid="budget-fit">
                  {r.budget.fits ? `В рамките на бюджета, остават ${eur(r.budget.diffEur)}` : `Над бюджета с ${eur(-r.budget.diffEur)}`}
                </p>
              )}
            </div>
            <table className="card w-full bg-surface text-sm">
              <tbody>
                {r.lines.filter((l) => l.eur > 0).map((l) => (
                  <tr key={l.key} className="border-b border-line last:border-0"><td className="px-5 py-2.5">{l.label}</td><td className="px-5 py-2.5 text-right tabular-nums">{eur(l.eur)}</td></tr>
                ))}
              </tbody>
            </table>
            <details className="card bg-surface p-5 text-xs text-ink-soft">
              <summary className="cursor-pointer text-sm font-semibold text-ink">Правила и източници</summary>
              <ul className="mt-3 space-y-3">
                {Object.values(BG_SOFIA.rules).map((x) => (
                  <li key={x.label}><b className="text-ink">{x.label}</b> — {x.basis}. В сила: {x.effectiveFrom}. <span className="text-amber">{RULE_STATUS_LABEL[x.status]}</span>.{"note" in x && x.note ? ` ${x.note}` : ""}</li>
                ))}
              </ul>
              <p className="mt-3">Изчисленията са детерминирани формули, без AI. Не са правен или данъчен съвет; точните суми дават нотариусът и банката.</p>
            </details>
          </section>
        </div>
      ) : (
        <div className="space-y-3" data-testid="calc-renovation">
          <section className="card grid gap-4 bg-surface p-6 sm:grid-cols-2 lg:grid-cols-4 print:hidden">
            <Num id="r-area" label="Използваема площ" suffix="m²" value={area} onChange={(v) => { setArea(v); rebuild({ area: v }); }} />
            <div className="sm:col-span-2">
              <label className={L} htmlFor="r-level">Вид ремонт</label>
              <select id="r-level" className="field" value={level} onChange={(e) => { const v = e.target.value as Level; setLevel(v); rebuild({ level: v }); }}>
                {LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label} — {l.hint}</option>)}
              </select>
            </div>
            <Num id="r-cont" label="Резерв" suffix="%" value={contPct} onChange={setContPct} />
            <div className="flex flex-wrap gap-4 text-sm sm:col-span-2 lg:col-span-4">
              {([["Кухня", kitchen, (v: boolean) => { setKitchen(v); rebuild({ kitchen: v }); }], ["Мебели, уреди, осветление", furnish, (v: boolean) => { setFurnish(v); rebuild({ furnish: v }); }], ["Интериорен проект", design, (v: boolean) => { setDesign(v); rebuild({ design: v }); }]] as const).map(([label, val, fn]) => (
                <label key={label} className="flex items-center gap-2"><input type="checkbox" checked={val} onChange={(e) => fn(e.target.checked)} className="h-4 w-4 accent-[var(--color-brand)]" />{label}</label>
              ))}
            </div>
          </section>

          <section className="grid gap-px border border-line bg-line sm:grid-cols-3" data-testid="renovation-totals">
            {([["Ниско", t.low], ["Очаквано", t.mid], ["Високо", t.high]] as const).map(([k, v]) => (
              <div key={k} className={k === "Очаквано" ? "bg-brand p-6 text-white" : "bg-surface p-6"}>
                <p className={`text-sm font-semibold ${k === "Очаквано" ? "" : "text-brand"}`}>{k}</p>
                <p className={`mt-2 text-4xl font-light leading-none tracking-[-0.03em] ${k === "Очаквано" ? "" : "text-brand"}`}>{eur(v)}</p>
                <p className={`mt-2 text-xs ${k === "Очаквано" ? "text-white/80" : "text-ink-faint"}`}>{area > 0 ? `${eur(v / area)} на m²` : ""}</p>
              </div>
            ))}
          </section>

          <div className="overflow-x-auto border border-line bg-surface">
            <table className="w-full min-w-[760px] text-sm">
              <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-faint">
                <th className="px-4 py-3">Позиция</th><th className="px-2 py-3">Кол.</th><th className="px-2 py-3">Ед. цена (очаквана)</th><th className="px-2 py-3 text-right">Ниско</th><th className="px-2 py-3 text-right">Очаквано</th><th className="px-4 py-3 text-right">Високо</th>
              </tr></thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={row.key} className="border-b border-line align-top">
                    <td className="px-4 py-2.5"><p className="font-medium">{row.label}</p><p className="text-xs text-ink-faint">{row.source} · <span className={row.status === "assumption" ? "text-amber" : ""}>{PRICE_STATUS_LABEL[row.status]}</span></p></td>
                    <td className="px-2 py-2.5"><input aria-label={`Количество: ${row.label}`} type="number" min={0} className="field w-24 py-1.5" value={Math.round(row.qty * 10) / 10}
                      onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) || 0 } : x)))} /> <span className="text-xs text-ink-faint">{row.unit}</span></td>
                    <td className="px-2 py-2.5"><input aria-label={`Единична цена: ${row.label}`} type="number" min={0} className="field w-28 py-1.5" value={Math.round(row.mid * 100) / 100}
                      onChange={(e) => { const v = Number(e.target.value) || 0; setRows((rs) => rs.map((x, j) => (j === i ? { ...x, mid: v, low: Math.min(x.low, v), high: Math.max(x.high, v) } : x))); }} /></td>
                    <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap text-ink-faint">{eur(row.qty * row.low)}</td>
                    <td className="px-2 py-2.5 text-right font-medium tabular-nums whitespace-nowrap">{eur(row.qty * row.mid)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap text-ink-faint">{eur(row.qty * row.high)}</td>
                  </tr>
                ))}
                <tr className="text-ink-soft"><td className="px-4 py-2.5">Резерв {contPct}%</td><td /><td /><td className="px-2 text-right tabular-nums">{eur(t.contingency.low)}</td><td className="px-2 text-right tabular-nums">{eur(t.contingency.mid)}</td><td className="px-4 text-right tabular-nums">{eur(t.contingency.high)}</td></tr>
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-3 print:hidden">
            <button type="button" className="btn-primary" onClick={download}>Изтегли за Excel (CSV)</button>
            <button type="button" className="btn-secondary" onClick={() => window.print()}>Запази като PDF</button>
            <button type="button" className="btn-ghost" onClick={() => { setTab("investment"); setInv((x) => ({ ...x, renovationEur: Math.round(t.worksMid * (1 + contPct / 100)), furnishingEur: Math.round(t.fitoutMid * (1 + contPct / 100)), contingencyPct: 0 })); setImported(true); }}>Пренеси в реалната инвестиция →</button>
          </div>
          <p className="text-xs text-ink-faint">Оценката е ориентировъчна: количества по площта, цени от публични ценоразписи в София и наши допускания, отбелязани за всеки ред. Не е оферта. Цената на ремонта зависи от състоянието на място — за точна сметка виж „Втори бюджет“.</p>
        </div>
      )}
    </div>
  );
}
