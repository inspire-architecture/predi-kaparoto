import "server-only";
import path from "node:path";
import { config } from "../config";
import { LocalStore } from "./local";
import { SupabaseStore } from "./supabase";
import type { Store } from "./types";
import { demoDuplicates, demoListings, demoProperties, demoSources } from "../seed";

const g = globalThis as unknown as { __pkStore?: Store };

export async function getStore(): Promise<Store> {
  if (!g.__pkStore) {
    const sb = config.supabase;
    g.__pkStore = sb ? new SupabaseStore(sb.url, sb.key) : new LocalStore(path.resolve(config.dataDir, "db.json"));
  }
  const store = g.__pkStore;
  if (store instanceof LocalStore) {
    if (store.isEmpty()) {
      await store.seed((db) => {
        db.sources.push(...demoSources);
        db.properties.push(...demoProperties);
        db.listings.push(...demoListings);
        db.duplicates.push(...demoDuplicates);
      });
    }
  }
  return store;
}

export type { Store };
