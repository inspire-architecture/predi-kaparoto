import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { currentAccount, safeNext } from "@/lib/auth";
import { config } from "@/lib/config";

export const metadata = { title: "Вход — Преди капарото" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  if (await currentAccount()) redirect(next);
  return (
    <div className="mx-auto grid max-w-[1180px] gap-3 lg:grid-cols-[1.1fr_1fr]">
      <section className="panel-dark flex flex-col justify-between gap-10 p-8 sm:p-12">
        <div>
          <p className="eyebrow !text-white/50">Вход</p>
          <h1 className="display mt-4 text-4xl sm:text-5xl">Твоите проверки<br />на едно място</h1>
        </div>
        <ul className="space-y-3 text-sm text-white/75">
          <li>— Доклади и плащания, свързани с имейла ти</li>
          <li>— Достъп от телефон и компютър</li>
          <li>— Търсенето и запазването работят и без вход</li>
        </ul>
      </section>
      <section className="card p-8 sm:p-12">
        {sp.expired && (
          <p role="alert" className="mb-4 rounded-none bg-amber-soft p-3 text-sm text-amber">Линкът е изтекъл или вече е използван. Поискай нов.</p>
        )}
        {next.startsWith("/orders/") && (
          <p className="mb-4 rounded-none bg-panel p-3 text-sm text-ink-soft">Влез, за да платиш. Поръчката ти остава запазена.</p>
        )}
        <h2 className="text-xl font-medium">Влез с имейл</h2>
        <p className="mt-1 mb-6 text-sm text-ink-soft">Ще получиш еднократен линк за вход.</p>
        <LoginForm next={next} google={!!config.google} />
      </section>
    </div>
  );
}
