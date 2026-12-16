import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/admin";
import { getStore } from "@/lib/store";
import { fmtDate } from "@/components/ui";

export const metadata = { title: "Клиенти — Администрация" };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await isAdmin())) redirect("/admin");
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q ?? "").trim().toLowerCase().slice(0, 120);
  const store = await getStore();
  const [accounts, orders, payments, contacts] = await Promise.all([store.listAccounts(), store.listAllOrders(), store.listAllPayments(), store.listRows("crm_contacts", { limit: 5000 })]);
  const list = accounts.filter((a) => !q || a.email.includes(q)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 300);
  return (
    <div className="space-y-6">
      <p className="text-sm"><Link href="/admin" className="text-brand-ink underline">← Администрация</Link></p>
      <h1 className="h-serif text-3xl">Клиенти</h1>
      <form method="get" className="flex flex-wrap gap-2">
        <input name="q" type="search" defaultValue={q} className="field max-w-sm" placeholder="Търси по имейл" aria-label="Търси по имейл" />
        <button className="btn-primary">Търси</button>
      </form>
      <section className="card p-5" data-testid="admin-clients">
        <p className="mb-3 text-sm text-ink-soft">{list.length} от {accounts.length} профила. Анонимните посетители без профил не са тук.</p>
        {list.length === 0 ? <p className="text-sm text-ink-faint">Няма профили.</p> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wide text-ink-faint"><th className="py-1.5 pr-3">Имейл</th><th className="pr-3">Регистрация (UTC)</th><th className="pr-3">Роля</th><th className="pr-3">Поръчки</th><th className="pr-3">Платени</th><th>CRM</th></tr></thead>
            <tbody>{list.map((a) => {
              const mine = orders.filter((o) => o.ownerId === a.id);
              const paid = payments.filter((p) => p.ownerId === a.id && !!p.paidAt).length;
              const c = contacts.find((x) => x.ownerId === a.id);
              return (
                <tr key={a.id} className="border-t border-line">
                  <td className="py-1.5 pr-3"><Link className="text-brand-ink underline" href={`/admin/clients/${a.id}`}>{a.email}</Link>{a.deletedAt && <span className="ml-2 text-xs text-amber">заявено изтриване</span>}</td>
                  <td className="pr-3">{fmtDate(a.createdAt)}</td><td className="pr-3">{a.role ?? "client"}</td><td className="pr-3 tabular-nums">{mine.length}</td><td className="pr-3 tabular-nums">{paid}</td>
                  <td className={c?.status === "conflict" ? "text-amber" : ""}>{c ? (c.status === "conflict" ? "конфликт" : "свързан") : "—"}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </section>
    </div>
  );
}
