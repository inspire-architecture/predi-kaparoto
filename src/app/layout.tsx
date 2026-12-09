import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { SiteHeader } from "@/components/SiteHeader";
import { modeSummary } from "@/lib/config";
import { currentAccount } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Преди капарото — независим помощник за купувачи на жилища в София",
  description: "Намери своя имот. Ние сме на твоя страна, дори да решиш да не купиш.",
  robots: { index: false, follow: false }, // not publicly launched
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f2f0ec" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const account = await currentAccount();
  return (
    <html lang="bg">
      <body className="min-h-dvh">
        {/* Blurred brick-city backdrop with a light veil so text panels stay calm. */}
        <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 bg-cover bg-center" style={{ backgroundImage: "url(/img/bg-city-blur.webp)" }} />
        <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 bg-[#f2f0ec]/60" />
        <SiteHeader mode={modeSummary()} signedIn={!!account} />
        <main className="mx-auto max-w-[1360px] px-3 pb-4 pt-5 sm:px-5">{children}</main>
        <footer className="mx-auto max-w-[1360px] px-3 pb-4 sm:px-5">
          <div className="panel-dark grid gap-8 p-8 sm:grid-cols-[1.4fr_1fr_1fr] sm:p-12">
            <div>
              <p className="text-lg font-extrabold tracking-tight">Преди капарото<span className="text-brand">.</span></p>
              <p className="mt-3 max-w-sm text-sm text-white/60">
                Не продаваме имоти. Не взимаме комисиона. Агенциите не влияят на класирането и на анализа.
              </p>
            </div>
            <div className="text-sm">
              <p className="eyebrow !text-white/40">Продукт</p>
              <ul className="mt-3 space-y-2 text-white/80">
                <li><Link href="/?go=1#search">Търсене</Link></li>
                <li><Link href="/saved">Запазени и сравнение</Link></li>
                <li><Link href="/#pricing">Цени</Link></li>
              </ul>
            </div>
            <div className="text-sm">
              <p className="eyebrow !text-white/40">Компания</p>
              <ul className="mt-3 space-y-2 text-white/80">
                <li><Link href="/how-we-work">Как работим</Link></li>
                <li><Link href="/account">Профил и плащания</Link></li>
                <li><Link href="/admin">Администрация</Link></li>
              </ul>
            </div>
            <p className="text-xs text-white/40 sm:col-span-3">© 2026 Преди капарото · пилотна версия</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
