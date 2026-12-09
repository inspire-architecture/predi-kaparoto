import Link from "next/link";
import { SavedCount } from "./SavedCount";

type Mode = { store: string; payments: string; analysis: string };

export function SiteHeader({ mode, signedIn }: { mode: Mode; signedIn: boolean }) {
  const demo = mode.store === "local" || mode.payments === "simulated" || mode.analysis === "demo_rules";
  return (
    <header className="sticky top-0 z-30 px-3 pt-3 sm:px-5">
      <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-2 rounded-full bg-white py-2 pl-5 pr-2 shadow-[0_8px_30px_rgba(20,20,15,0.06)]">
        <Link href="/" className="flex items-center gap-2 whitespace-nowrap text-[15px]">
          <span aria-hidden className="grid h-7 w-7 place-items-center rounded-lg bg-brand text-[13px] font-extrabold text-ink">П</span><span className="font-extrabold tracking-tight">Преди капарото</span>
        </Link>
        <nav className="hidden items-center gap-1 text-sm md:flex" aria-label="Основна навигация">
          <Link href="/?go=1#search" className="btn-ghost px-3">Търсене</Link>
          <Link href="/saved" className="btn-ghost px-3">Запазени <SavedCount /></Link>
          <Link href="/how-we-work" className="btn-ghost px-3">Как работим</Link>
          <Link href="/#pricing" className="btn-ghost px-3">Цени</Link>
        </nav>
        <div className="flex items-center gap-1.5">
          <Link href="/saved" className="btn-ghost px-3 md:hidden" aria-label="Запазени">★<SavedCount /></Link>
          <Link href={signedIn ? "/account" : "/login"} className="btn-secondary px-4 py-2">
            {signedIn ? "Профил" : "Вход"}
          </Link>
          <Link href="/?go=1#search" className="btn-primary hidden px-4 py-2 sm:inline-flex">Започни ↗</Link>
        </div>
      </div>
      {demo && (
        <p className="mx-auto mt-2 w-fit max-w-[1180px] rounded-full bg-amber-soft px-4 py-1 text-center text-[11px] text-amber">
          Демо режим:{" "}
          {[
            mode.store === "local" && "фиктивни имоти",
            mode.payments === "simulated" && "симулирано плащане",
            mode.analysis === "demo_rules" && "примерен анализ без AI",
          ].filter(Boolean).join(" · ")}
        </p>
      )}
    </header>
  );
}
