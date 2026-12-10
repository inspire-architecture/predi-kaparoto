import type { FindingStatus } from "@/lib/types";

export function DemoBadge() {
  return (
    <span className="pill bg-amber-soft text-amber" title="Фиктивен имот за демонстрация">
      ДЕМО
    </span>
  );
}

const statusStyle: Record<FindingStatus, { cls: string; label: string; icon: string }> = {
  confirmed: { cls: "bg-brand-soft text-brand-ink", label: "потвърдено от посочения източник", icon: "✓" },
  discrepancy: { cls: "bg-amber-soft text-amber", label: "разминаване", icon: "≠" },
  not_verified: { cls: "bg-mist text-ink-soft", label: "не е проверено", icon: "?" },
};

export function StatusPill({ status }: { status: FindingStatus }) {
  const s = statusStyle[status];
  return (
    <span className={`pill ${s.cls}`}>
      <span aria-hidden>{s.icon}</span> {s.label}
    </span>
  );
}

export function PropertyVisual({ hue, demo, label }: { hue: number; demo: boolean; label: string }) {
  return (
    <div
      className="relative flex aspect-[4/3] w-full items-end overflow-hidden rounded-none"
      style={{ background: `linear-gradient(140deg, hsl(${hue} 22% 86%), hsl(${(hue + 40) % 360} 18% 74%))` }}
      role="img"
      aria-label={demo ? `Илюстрация (демо имот): ${label}` : `Илюстрация: ${label}`}
    >
      <svg viewBox="0 0 120 90" className="absolute inset-0 h-full w-full opacity-40" aria-hidden>
        <g fill="none" stroke="white" strokeWidth="1.2">
          <rect x="18" y="16" width="84" height="60" />
          <line x1="58" y1="16" x2="58" y2="76" />
          <line x1="18" y1="46" x2="58" y2="46" />
          <line x1="58" y1="54" x2="102" y2="54" />
        </g>
      </svg>
      <span className="relative m-2 rounded-none bg-white/80 px-2 py-0.5 text-[11px] text-ink-soft">
        {demo ? "Илюстрация · няма снимки на демо имот" : "Снимките остават при източника"}
      </span>
    </div>
  );
}

export function fmtEur(n: number) {
  return `${n.toLocaleString("bg-BG")} €`;
}

export function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("bg-BG", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Sofia" });
}

export function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="card p-5 sm:p-6">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="h-serif text-xl text-ink">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
