import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "pk-sub-"));
const { getStore } = await import("@/lib/store");
const { parseSubmission, publishSubmission } = await import("@/lib/submissions");

const account = { id: "acc_1", email: "owner@example.com", createdAt: "", lastLoginAt: "" };
const base = {
  role: "owner", title: "Двустаен в Лозенец", district: "Лозенец", priceEur: "185000", areaNet: "62", areaGross: "74",
  bedrooms: "1", floor: "3", totalFloors: "6", construction: "тухла", condition: "завършен", yearBuilt: "2009",
  description: "Светъл апартамент с южно изложение, тераса и мазе. Близо до парк.", rightsDeclared: true,
};

describe("listing submissions", () => {
  it("accepts a valid listing as pending review", () => {
    const r = parseSubmission(base, account);
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.value.status).toBe("pending_review"); expect(r.value.contactEmail).toBe("owner@example.com"); }
  });

  it("rejects missing rights, ЕГН in text and impossible values", () => {
    expect(parseSubmission({ ...base, rightsDeclared: false }, account)).toMatchObject({ ok: false });
    const egn = parseSubmission({ ...base, description: base.description + " ЕГН 7501020018" }, account);
    expect(egn.ok).toBe(false);
    if (!egn.ok) expect(egn.error).toMatch(/ЕГН/);
    expect(parseSubmission({ ...base, areaNet: "90", areaGross: "70" }, account)).toMatchObject({ ok: false });
    expect(parseSubmission({ ...base, floor: "9", totalFloors: "6" }, account)).toMatchObject({ ok: false });
    expect(parseSubmission({ ...base, district: "Ню Йорк" }, account)).toMatchObject({ ok: false });
    expect(parseSubmission({ ...base, role: "agency" }, account)).toMatchObject({ ok: false });
  });

  it("is private until published; publishing is idempotent and creates a public property", async () => {
    const store = await getStore();
    const r = parseSubmission(base, account);
    if (!r.ok) throw new Error(r.error);
    await store.insertSubmission(r.value);
    const before = (await store.listPublicProperties()).length;
    expect((await store.listPublicProperties()).some((p) => p.title === base.title)).toBe(false);
    const pub = await publishSubmission(store, r.value);
    await store.updateSubmission(pub);
    expect(pub.status).toBe("published");
    expect((await store.listPublicProperties()).length).toBe(before + 1);
    const again = await publishSubmission(store, (await store.getSubmission(r.value.id))!);
    expect(again.propertyId).toBe(pub.propertyId);
    expect((await store.listPublicProperties()).length).toBe(before + 1);
    const listings = await store.listListings([pub.propertyId!]);
    expect(listings).toHaveLength(1);
    expect(listings[0].sourceId).toBe("direct");
    expect(await store.listSubmissionsByOwner("acc_1")).toHaveLength(1);
  });

  it("adds an offer to an existing property when the cadastral id matches", async () => {
    const store = await getStore();
    const p01 = (await store.getProperty("p01"))!;
    expect(p01.cadastralId).toBeTruthy();
    const r = parseSubmission({ ...base, cadastralId: p01.cadastralId }, account);
    if (!r.ok) throw new Error(r.error);
    const before = (await store.listListings(["p01"])).length;
    const pub = await publishSubmission(store, r.value);
    expect(pub.propertyId).toBe("p01");
    expect((await store.listListings(["p01"])).length).toBe(before + 1);
  });
});
