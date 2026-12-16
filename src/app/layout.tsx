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

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f0f0ee" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const account = await currentAccount();
  return (
    <html lang="bg">
      <body className="min-h-dvh">
        <SiteHeader mode={modeSummary()} signedIn={!!account} />
        <main className="mx-auto max-w-[1240px] px-4 pb-16 pt-8 sm:px-6">{children}</main>
        <footer className="border-t border-line">
          <div className="mx-auto grid max-w-[1240px] gap-8 px-4 py-12 sm:grid-cols-[1.4fr_1fr_1fr] sm:px-6">
            <div>
              <p className="text-[15px] font-semibold text-brand">Преди капарото</p>
              <p className="mt-3 max-w-sm text-sm text-ink-soft">
                Не продаваме имоти. Не взимаме комисиона. Агенциите не влияят на класирането и на анализа.
              </p>
            </div>
            <div className="text-sm">
              <p className="eyebrow !text-ink-faint">Продукт</p>
              <ul className="mt-3 space-y-2 text-ink-soft">
                <li><Link href="/?go=1#search" className="hover:text-brand">Търсене</Link></li>
                <li><Link href="/analyze" className="hover:text-brand">Анализирай имот</Link></li>
                <li><Link href="/sample-report" className="hover:text-brand">Примерен анализ</Link></li>
                <li><Link href="/saved" className="hover:text-brand">Запазени и сравнение</Link></li>
                <li><Link href="/calculators" className="hover:text-brand">Калкулатори</Link></li>
                <li><Link href="/packages" className="hover:text-brand">Пакети и цени</Link></li>
              </ul>
            </div>
            <div className="text-sm">
              <p className="eyebrow !text-ink-faint">Компания</p>
              <ul className="mt-3 space-y-2 text-ink-soft">
                <li><Link href="/how-we-work" className="hover:text-brand">Как работим</Link></li>
                <li><Link href="/how-we-earn" className="hover:text-brand">Как печелим</Link></li>
                <li><Link href="/list-property" className="hover:text-brand">Листвай имот</Link></li>
                <li><Link href="/account" className="hover:text-brand">Профил и плащания</Link></li>
                <li><Link href="/admin" className="hover:text-brand">Администрация</Link></li>
              </ul>
            </div>
            <p className="text-xs text-ink-faint sm:col-span-3">© 2026 Преди капарото · пилотна версия</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
