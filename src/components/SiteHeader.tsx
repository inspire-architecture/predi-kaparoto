import Link from "next/link";
import { SavedCount } from "./SavedCount";

export function SiteHeader({ mode }: { mode: { store: string; payments: string; analysis: string } }) {
  const demo = mode.store === "local" || mode.payments === "simulated" || mode.analysis === "demo_rules";
  return (
    <header className="border-b border-line bg-paper/90 backdrop-blur supports-[backdrop-filter]:bg-paper/75 sticky top-0 z-20">
      {demo && (
        <div className="bg-amber-soft px-4 py-1.5 text-center text-xs text-amber">
          Демо режим:{" "}
          {[
            mode.store === "local" && "фиктивни имоти, локално хранилище",
            mode.payments === "simulated" && "симулирано плащане",
            mode.analysis === "demo_rules" && "примерен анализ по правила (без AI)",
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
      )}
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" className="flex items-baseline gap-2">
          <span className="h-serif text-lg text-ink">Преди капарото</span>
          <span className="hidden text-xs text-ink-faint sm:inline">независим помощник за купувачи · София</span>
        </Link>
        <nav className="flex items-center gap-1 text-sm">
          <Link href="/" className="btn-ghost px-3 py-2">Търсене</Link>
          <Link href="/saved" className="btn-ghost px-3 py-2">
            Запазени <SavedCount />
          </Link>
          <Link href="/how-we-work" className="btn-ghost hidden px-3 py-2 sm:inline-flex">Как работим</Link>
        </nav>
      </div>
    </header>
  );
}
