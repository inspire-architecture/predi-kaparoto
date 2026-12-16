import "server-only";
import { config } from "../config";

/**
 * GoHighLevel (LeadConnector) API v2, one sub-account, server side only.
 * Used endpoints: contact duplicate search, contact upsert, add/remove tags,
 * get contact. We never send DND, never overwrite tags, and never send
 * property links, documents, addresses or payment data.
 */
export class GhlError extends Error {
  constructor(public status: number, public retryable: boolean, public retryAfterSec?: number) { super(`ghl_${status}`); }
}

export interface GhlContact { id: string; email?: string | null; tags: string[]; customFields: Record<string, string>; dnd: boolean; dndChannels: { email: boolean; sms: boolean } }
export interface GhlClient {
  findByEmail(email: string): Promise<GhlContact | null>;
  getContact(id: string): Promise<GhlContact | null>;
  upsert(a: { email: string; phone?: string; fields: Record<string, string> }): Promise<{ contactId: string; isNew: boolean }>;
  addTags(contactId: string, tags: string[]): Promise<void>;
  removeTags(contactId: string, tags: string[]): Promise<void>;
}

type Raw = { id: string; email?: string | null; tags?: string[]; dnd?: boolean; dndSettings?: Record<string, { status?: string }>; customFields?: { id: string; value?: unknown }[] };
function toContact(c: Raw, idToKey: Record<string, string>): GhlContact {
  const on = (ch: string) => ["active", "permanent"].includes(c.dndSettings?.[ch]?.status ?? "");
  const customFields: Record<string, string> = {};
  for (const f of c.customFields ?? []) if (idToKey[f.id]) customFields[idToKey[f.id]] = String(f.value ?? "");
  return { id: c.id, email: c.email, tags: c.tags ?? [], customFields, dnd: c.dnd === true, dndChannels: { email: c.dnd === true || on("email"), sms: c.dnd === true || on("sms") } };
}

export function httpGhlClient(): GhlClient | null {
  const cfg = config.ghl;
  if (!cfg) return null;
  const idToKey = Object.fromEntries(Object.entries(cfg.fieldMap).map(([k, id]) => [id, k]));
  async function call<T>(method: string, path: string, body?: unknown): Promise<T | null> {
    let res: Response;
    try {
      res = await fetch(`${cfg!.base}${path}`, {
        method, signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Bearer ${cfg!.token}`, Version: cfg!.version, Accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch { throw new GhlError(0, true); }
    if (res.status === 404) return null;
    if (res.status === 429 || res.status >= 500) throw new GhlError(res.status, true, Number(res.headers.get("retry-after")) || undefined);
    if (!res.ok) throw new GhlError(res.status, false); // the body is not logged: it may echo contact data
    return (await res.json().catch(() => ({}))) as T;
  }
  return {
    async findByEmail(email) {
      const r = await call<{ contact?: Raw | null }>("GET", `/contacts/search/duplicate?locationId=${encodeURIComponent(cfg.locationId)}&email=${encodeURIComponent(email)}`);
      return r?.contact ? toContact(r.contact, idToKey) : null;
    },
    async getContact(id) {
      const r = await call<{ contact?: Raw }>("GET", `/contacts/${encodeURIComponent(id)}`);
      return r?.contact ? toContact(r.contact, idToKey) : null;
    },
    async upsert({ email, phone, fields }) {
      const customFields = Object.entries(fields).filter(([k]) => cfg.fieldMap[k]).map(([k, v]) => ({ id: cfg.fieldMap[k], fieldValue: v }));
      const r = await call<{ contact: Raw; new?: boolean }>("POST", "/contacts/upsert", { locationId: cfg.locationId, email, ...(phone ? { phone } : {}), customFields });
      if (!r?.contact?.id) throw new GhlError(502, true);
      return { contactId: r.contact.id, isNew: r.new === true };
    },
    async addTags(id, tags) { await call("POST", `/contacts/${encodeURIComponent(id)}/tags`, { tags }); },
    async removeTags(id, tags) { await call("DELETE", `/contacts/${encodeURIComponent(id)}/tags`, { tags }); },
  };
}

/** In-memory stand-in for local work and tests. It counts calls and can be told to fail. */
export class MockGhl implements GhlClient {
  contacts = new Map<string, GhlContact>();
  calls = { upsert: 0, addTags: 0, removeTags: 0, find: 0, get: 0 };
  tagAdds: { contactId: string; tag: string }[] = [];
  failWith: GhlError | null = null;
  private n = 0;
  private check() { if (this.failWith) throw this.failWith; }
  async findByEmail(email: string) { this.calls.find++; this.check(); return [...this.contacts.values()].find((c) => c.email === email) ?? null; }
  async getContact(id: string) { this.calls.get++; this.check(); return this.contacts.get(id) ?? null; }
  async upsert(a: { email: string; phone?: string; fields: Record<string, string> }) {
    this.calls.upsert++; this.check();
    let c = [...this.contacts.values()].find((x) => x.email === a.email);
    const isNew = !c;
    if (!c) { c = { id: `mock_${++this.n}`, email: a.email, tags: [], customFields: {}, dnd: false, dndChannels: { email: false, sms: false } }; this.contacts.set(c.id, c); }
    c.customFields = { ...c.customFields, ...a.fields };
    return { contactId: c.id, isNew };
  }
  async addTags(id: string, tags: string[]) { this.calls.addTags++; this.check(); const c = this.contacts.get(id); if (c) for (const t of tags) { if (!c.tags.includes(t)) c.tags.push(t); this.tagAdds.push({ contactId: id, tag: t }); } }
  async removeTags(id: string, tags: string[]) { this.calls.removeTags++; this.check(); const c = this.contacts.get(id); if (c) c.tags = c.tags.filter((t) => !tags.includes(t)); }
}

const g = globalThis as unknown as { __pkGhl?: GhlClient | null; __pkGhlMock?: MockGhl };
export function setGhlClient(c: GhlClient | null) { g.__pkGhl = c; }
/** Real client when configured; a mock outside production; nothing in production without configuration. */
export function ghlClient(): { client: GhlClient; mock: boolean } | null {
  if (g.__pkGhl) return { client: g.__pkGhl, mock: g.__pkGhl instanceof MockGhl };
  const real = httpGhlClient();
  if (real) return { client: real, mock: false };
  if (config.isProduction && process.env.ALLOW_SIMULATED_PAYMENTS !== "1") return null;
  return { client: (g.__pkGhlMock ??= new MockGhl()), mock: true };
}
