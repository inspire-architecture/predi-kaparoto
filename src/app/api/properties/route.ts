import { config } from "@/lib/config";
import type { NextRequest } from "next/server";
import { getStore } from "@/lib/store";
import { currentOwnerId } from "@/lib/session";
import { buildOffers } from "@/lib/search";
import { fail, json } from "@/lib/http";

/** Saved/compare view: returns only properties visible to this browser. */
export async function GET(req: NextRequest) {
  if (!config.catalogEnabled) return fail("Не е намерено", 404);
  const ids = (req.nextUrl.searchParams.get("ids") ?? "").split(",").filter((x) => /^[\w-]{1,40}$/.test(x)).slice(0, 50);
  const owner = await currentOwnerId();
  const store = await getStore();
  const props = (await store.getPropertiesByIds(ids)).filter((p) => !p.ownerId || p.ownerId === owner);
  const [listings, sources] = await Promise.all([store.listListings(props.map((p) => p.id)), store.listSources()]);
  return json({
    properties: props.map((p) => ({ ...p, ownerId: undefined, mine: !!p.ownerId, offers: buildOffers(listings.filter((l) => l.propertyId === p.id), sources) })),
  });
}
