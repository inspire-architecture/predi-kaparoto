import Link from "next/link";
import { SavedCount } from "./SavedCount";
import { t } from "@/lib/i18n";

type Mode = { store: string; payments: string; analysis: string };

export function SiteHeader({ mode, signedIn }: { mode: Mode; signedIn: boolean }) {
  const demo = mode.store === "local" || mode.payments === "simulated" || mode.analysis === "demo_rules";
  const T = t().nav;
  const nav = "px-2.5 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft hover:text-brand";
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/95">
      {demo && (
        <p className="bg-amber-soft px-4 py-1 text-center text-[11px] text-amber">
          Демо режим:{" "}
          {[
            mode.store === "local" && "фиктивни имоти",
            mode.payments === "simulated" && "симулирано плащане",
            mode.analysis === "demo_rules" && "примерен анализ без AI",
          ].filter(Boolean).join(" · ")}
        </p>
      )}
      <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 whitespace-nowrap">
          <svg aria-hidden viewBox="0 0 20 20" className="h-5 w-5 fill-brand"><path d="M10 1 1 8v11h6v-6h6v6h6V8z" /></svg>
          <span className="text-[15px] font-semibold tracking-tight text-brand">Преди капарото</span>
        </Link>
        <nav className="hidden items-center whitespace-nowrap lg:flex" aria-label="Основна навигация">
          <Link href="/?go=1#search" className={nav}>{T.search}</Link>
          <Link href="/analyze" className={nav}>{T.analyze}</Link>
          <Link href="/saved" className={nav}>{T.compare} <SavedCount /></Link>
          <Link href="/calculators" className={nav}>{T.calculators}</Link>
          <Link href="/packages" className={nav}>{T.packages}</Link>
          <Link href={signedIn ? "/account" : "/login"} className={nav}>{signedIn ? T.account : T.login}</Link>
        </nav>
        <div className="flex items-center gap-1 lg:hidden">
          <Link href="/analyze" className={nav}>Анализ</Link>
          <Link href="/saved" className={nav} aria-label={T.saved}>★<SavedCount /></Link>
          <Link href={signedIn ? "/account" : "/login"} className={nav}>{signedIn ? T.account : T.login}</Link>
        </div>
      </div>
    </header>
  );
}
