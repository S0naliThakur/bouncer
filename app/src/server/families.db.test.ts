import { afterEach, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { db } from "./db/client";
import { families } from "./db/schema";
import { findFamily } from "./families";
import { demoFamily } from "./family";

// Finding a family by payment id, guardian or account must give the same answer under one readiness rule.
// Opt in with RUN_DB_TESTS=1; every row it creates is deleted.
const enabled = process.env.RUN_DB_TESTS === "1";
const randomAddress = () => privateKeyToAccount(generatePrivateKey()).address;
const hash = `0x${"cd".repeat(32)}` as const;
const created: string[] = [];

async function familyRow(funded: boolean) {
  const guardian = randomAddress();
  const [f] = await db()
    .insert(families)
    .values({ guardian, recovery: randomAddress(), account: randomAddress(), settlement: randomAddress(), setupStep: 6, fundTx: funded ? hash : null })
    .returning();
  created.push(f!.id);
  return f!;
}

describe.skipIf(!enabled)("findFamily", () => {
  afterEach(async () => {
    if (created.length) await db().delete(families).where(inArray(families.id, created.splice(0)));
  });

  it("finds the demo family by its null id, its owner and its account", async () => {
    const demo = demoFamily();
    expect(await findFamily({ id: null })).toEqual(demo);
    expect(await findFamily({ guardian: demo.guardian })).toEqual(demo);
    expect(await findFamily({ account: demo.account })).toEqual(demo);
  });

  it("finds a funded family the same way by id, guardian and account (any letter case)", async () => {
    const row = await familyRow(true);
    const byId = await findFamily({ id: row.id });
    expect(byId?.id).toBe(row.id);
    expect(await findFamily({ guardian: row.guardian as `0x${string}` })).toEqual(byId);
    expect(await findFamily({ account: row.account!.toLowerCase() as `0x${string}` })).toEqual(byId);
  });

  it("finds no family by any key while setup is unfinished, even with every step counted", async () => {
    const row = await familyRow(false);
    expect(await findFamily({ id: row.id })).toBeNull();
    expect(await findFamily({ guardian: row.guardian as `0x${string}` })).toBeNull();
    expect(await findFamily({ account: row.account as `0x${string}` })).toBeNull();
  });
});
