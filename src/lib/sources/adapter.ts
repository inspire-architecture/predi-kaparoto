import type { Source } from "../types";
import type { RawRow } from "../importer/parse";

/**
 * Contract for automated sources (e.g. a large portal's official feed or API).
 * MVP ships the portal adapter DISABLED. It may be enabled only after written
 * confirmation of access and of rights for the specific fields, photos,
 * storage and display — recorded on the Source. No scraping, no bulk crawling,
 * no circumvention of rate limits or technical restrictions.
 */
export interface SourceAdapter {
  sourceId: string;
  /** Pull listings through the officially granted channel (feed URL / API). */
  fetch(): Promise<RawRow[]>;
}

export function assertAdapterAllowed(source: Source, requiredFields: string[]) {
  const r = source.rights;
  const missingFields = requiredFields.filter((f) => !r.fields.includes(f) && !r.fields.includes("all"));
  if (!source.enabled) throw new Error(`Източникът ${source.id} е изключен`);
  if (!r.accessConfirmed || !r.storage || !r.display) throw new Error(`Няма потвърден достъп/права за ${source.id}`);
  if (missingFields.length) throw new Error(`Няма права за полета: ${missingFields.join(", ")}`);
}

export const portalAdapter: SourceAdapter = {
  sourceId: "portal-adapter",
  async fetch() {
    // Intentionally not implemented: wire the portal's official feed/API here
    // once a partnership with explicit rights exists. Until then this throws.
    throw new Error("Адаптерът за портал е изключен по подразбиране и няма активна интеграция.");
  },
};
