import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { SiteHeader } from "@/components/SiteHeader";
import { modeSummary } from "@/lib/config";

export const metadata: Metadata = {
  title: "Преди капарото — независим помощник за купувачи на жилища в София",
  description: "Намери своя имот. Ние сме на твоя страна, дори да решиш да не купиш.",
  robots: { index: false, follow: false }, // MVP: not publicly launched
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f7f6f2" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bg">
      <body className="min-h-dvh">
        <SiteHeader mode={modeSummary()} />
        <main className="mx-auto max-w-6xl px-4 pb-16 pt-6">{children}</main>
        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-ink-faint sm:flex-row sm:justify-between">
            <p>Не продаваме имоти и не получаваме комисиона. Агенциите не влияят на класирането и анализа.</p>
            <p className="flex gap-4">
              <Link href="/how-we-work" className="hover:text-ink">Как работим</Link>
              <Link href="/admin" className="hover:text-ink">Админ</Link>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
