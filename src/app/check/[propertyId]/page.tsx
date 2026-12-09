import Link from "next/link";
import { notFound } from "next/navigation";
import { getVisibleProperty } from "@/lib/access";
import { currentOwnerId } from "@/lib/session";
import { CheckForm } from "@/components/CheckForm";
import { DemoBadge } from "@/components/ui";

export default async function CheckPage({ params }: { params: Promise<{ propertyId: string }> }) {
  const { propertyId } = await params;
  const p = await getVisibleProperty(propertyId, await currentOwnerId());
  if (!p) notFound();
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link href={`/property/${p.id}`} className="text-sm text-ink-soft hover:text-ink">← {p.title}</Link>
      <div>
        <h1 className="h-serif flex items-center gap-3 text-3xl">Провери преди капаро {p.demo && <DemoBadge />}</h1>
        <p className="mt-2 text-ink-soft">
          Кажи ни какво е важно за теб и добави плана, ако го имаш. Преди плащане ще проверим дали материалът е достатъчен за полезен доклад.
        </p>
      </div>
      <CheckForm
        propertyId={p.id}
        hasListingPlan={p.hasPlan}
        knownArea={p.areaNet}
        knownCadastral={p.cadastralId}
      />
    </div>
  );
}
