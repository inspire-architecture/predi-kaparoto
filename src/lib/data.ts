import "server-only";
import { getStore } from "./store";
import { buildOffers } from "./search";
import type { Property } from "./types";

export async function loadPropertyBundle(p: Property) {
  const store = await getStore();
  const [listings, sources] = await Promise.all([store.listListings([p.id]), store.listSources()]);
  const offers = buildOffers(listings, sources);
  return { property: p, listings, offers };
}
