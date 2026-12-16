import { notFound } from "next/navigation";
import { config, formatEur } from "@/lib/config";
import { CATALOG } from "@/lib/catalog";
import { getStore } from "@/lib/store";
import { currentOwnerId } from "@/lib/session";
import { SimulatedPayButton } from "@/components/OrderActions";

export default async function SimulatedPay({ params }: { params: Promise<{ paymentId: string }> }) {
  if (!config.simulationAllowed) notFound();
  const { paymentId } = await params;
  const owner = await currentOwnerId();
  const p = await (await getStore()).getPayment(paymentId);
  if (!p || p.ownerId !== owner || p.provider !== "simulated") notFound();
  return (
    <div className="mx-auto max-w-md space-y-5">
      <div className="rounded-none border-2 border-dashed border-amber bg-amber-soft p-5 text-amber">
        <p className="text-sm font-semibold uppercase tracking-wide">Симулирано плащане</p>
        <p className="mt-1 text-sm">Това е демо. Няма реална транзакция, няма карта и няма Stripe. Използва се същата сървърна логика като при потвърдено плащане.</p>
      </div>
      <div className="card space-y-3 p-5">
        <p className="text-sm text-ink-soft">{p.package ? `Анализ на един имот — ${CATALOG[p.package].name}` : "Анализ на един имот"}</p>
        <p className="text-3xl">{formatEur(p.amountCents)}</p>
        {p.status === "paid" ? <p className="text-sm text-brand-ink">Вече е отбелязано като платено.</p> : <SimulatedPayButton paymentId={p.id} orderId={p.orderId} />}
      </div>
    </div>
  );
}
