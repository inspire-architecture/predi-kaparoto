import type { Finding, Report } from "@/lib/types";
import { StatusPill, fmtDate } from "./ui";

const SECTIONS: { key: keyof Report["sections"]; title: string; intro: string }[] = [
  { key: "architecture", title: "Архитектура и кадастър", intro: "Разпределение, площи и предназначение — обявата срещу наличния план или схема." },
  { key: "ownership", title: "Собственост и тежести", intro: "Без официална справка тук всичко остава „не е проверено“. Документите се проверяват от адвокат в отделен защитен процес." },
  { key: "developer", title: "Инвеститор и строител", intro: "Продавач, инвеститор и строител поотделно. ЕИК и документи — само когато има установена връзка със сградата." },
];

export function ReportView({ report }: { report: Report }) {
  const all = Object.values(report.sections).flat();
  const count = (s: Finding["status"]) => all.filter((f) => f.status === s).length;
  return (
    <div className="space-y-6" data-testid="report">
      <div className="card border-brand/50 bg-brand-soft p-5 sm:p-6">
        <p className="text-xs font-medium uppercase tracking-wide text-brand-ink">Следващо действие</p>
        <p className="h-serif mt-1 text-2xl text-ink" data-testid="next-action">{report.nextAction.title}</p>
        <p className="mt-2 text-sm text-ink-soft">{report.nextAction.why}</p>
        <p className="mt-3 text-xs text-ink-faint">Докладът не казва „купи“ или „не купувай“. Решението е твое.</p>
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        <span className="pill bg-brand-soft text-brand-ink">{count("confirmed")} потвърдени</span>
        <span className="pill bg-amber-soft text-amber">{count("discrepancy")} разминавания</span>
        <span className="pill bg-mist text-ink-soft">{count("not_verified")} непроверени</span>
        <span className="pill bg-mist text-ink-soft">
          {report.generator === "claude" ? `AI анализ (${report.model}) + автоматични проверки` : "Примерен доклад: демо анализ по правила, без AI"}
        </span>
      </div>

      {SECTIONS.map((s) => (
        <section key={s.key} className="card p-5 sm:p-6">
          <h2 className="h-serif text-xl">{s.title}</h2>
          <p className="mb-4 text-sm text-ink-soft">{s.intro}</p>
          <ul className="space-y-3">
            {report.sections[s.key].map((f, i) => (
              <li key={i} className="rounded-none border border-line p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-medium text-ink">{f.claim}</p>
                  <StatusPill status={f.status} />
                </div>
                <p className="mt-1 text-sm text-ink-soft"><span className="text-ink-faint">Какво се вижда: </span>{f.observed}</p>
                <p className="mt-2 text-xs text-ink-faint">
                  Източник: {f.sourceRef.label}{f.sourceRef.page ? `, стр. ${f.sourceRef.page}` : ""} · {fmtDate(f.date)}
                </p>
                <p className="mt-1 text-sm"><span className="text-ink-faint">Следваща проверка: </span>{f.nextCheck}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {report.extras && <Extras x={report.extras} />}

      {report.scopeNotes.length > 0 && (
        <section className="card p-5 text-sm">
          <h2 className="mb-2 font-medium">Обхват и ограничения</h2>
          <ul className="list-disc space-y-1 pl-5 text-ink-soft">
            {report.scopeNotes.map((n, i) => <li key={i}>{n}</li>)}
          </ul>
        </section>
      )}
    </div>
  );
}

const eur = (n: number) => `${n.toLocaleString("bg-BG")} €`;

function List({ items }: { items: string[] }) {
  return <ul className="list-disc space-y-1 pl-5 text-sm text-ink-soft">{items.map((i) => <li key={i}>{i}</li>)}</ul>;
}

/** Deterministic parts: missing data, viewing questions and, for Pro and Premium, ranges with their assumptions. */
function Extras({ x }: { x: NonNullable<Report["extras"]> }) {
  return (
    <>
      <section className="card p-5 sm:p-6" data-testid="report-missing"><h2 className="h-serif mb-3 text-xl">Липсващи данни</h2><List items={x.missing} /></section>
      <section className="card p-5 sm:p-6" data-testid="report-questions"><h2 className="h-serif mb-3 text-xl">Въпроси за огледа</h2><List items={x.viewingQuestions} /></section>
      {x.renovation && (
        <section className="card p-5 sm:p-6" data-testid="report-renovation">
          <h2 className="h-serif text-xl">Ремонт — ориентировъчен диапазон</h2>
          <p className="mt-2 text-sm text-ink-soft">{x.renovation.level}, {x.renovation.areaM2} m²</p>
          <p className="numeral mt-3 text-3xl">{eur(x.renovation.lowEur)} – {eur(x.renovation.highEur)}</p>
          <p className="mb-3 text-sm text-ink-soft">очаквано {eur(x.renovation.midEur)} · не е оферта</p>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-faint">Допускания</p><List items={x.renovation.assumptions} />
        </section>
      )}
      {x.budget && (
        <section className="card p-5 sm:p-6" data-testid="report-budget">
          <h2 className="h-serif text-xl">Общ бюджет</h2>
          <p className="numeral mt-3 text-3xl">{eur(x.budget.totalEur)}</p>
          <p className="mb-3 text-sm text-ink-soft">от които такси по сделката {eur(x.budget.feesEur)}{x.budget.fits === null ? "" : x.budget.fits ? " · в рамките на посочения бюджет" : " · над посочения бюджет"}</p>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-faint">Допускания</p><List items={x.budget.assumptions} />
        </section>
      )}
      {x.negotiation && <section className="card p-5 sm:p-6" data-testid="report-negotiation"><h2 className="h-serif mb-3 text-xl">Аргументи за преговори</h2><List items={x.negotiation} /><p className="mt-3 text-xs text-ink-faint">Само установени факти и ориентири с посочени допускания. Не измисляме дефекти.</p></section>}
      {x.expertOpinion && (
        <section className="card border-brand/50 p-5 sm:p-6" data-testid="report-expert">
          <h2 className="h-serif mb-3 text-xl">Становище от архитект</h2>
          <p className="whitespace-pre-line text-sm">{x.expertOpinion.text}</p>
          <p className="mt-3 text-xs text-ink-faint">Одобрено от {x.expertOpinion.approvedBy} на {fmtDate(x.expertOpinion.approvedAt)}.</p>
        </section>
      )}
    </>
  );
}
