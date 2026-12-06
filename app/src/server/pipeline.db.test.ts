import { copy } from "@/content/copy";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inArray } from "drizzle-orm";
import { getAddress, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { approvalTypedData, type UnsignedMetaTx } from "@/lib/approval-typed-data";
import { chain } from "./config";
import { db } from "./db/client";
import { families, payments } from "./db/schema";
import type { Payee } from "./directory";
import type { Extraction } from "./extractor";
import { advance, approveByOwner, type Deps } from "./pipeline";
import { paymentsPage } from "./queries";
import { TxStatus } from "./treasury";

// Exercises the pipeline's real SQL (row locks, advisory locks, the separate failure transaction) against the
// configured Postgres, with the AI and the chain faked. Opt in with RUN_DB_TESTS=1. Every row it creates is deleted.
const enabled = process.env.RUN_DB_TESTS === "1";

const alice = getAddress("0xD72619Bf4808A9Ea6EBaD4B2635F2906F53FE63e");
const hash = `0x${"ab".repeat(32)}` as const;
const created: string[] = [];
const createdFamilies: string[] = [];

/** A ready self-serve family row (funded) with made-up contract addresses; the chain is faked in these tests. */
async function family(guardian: `0x${string}`) {
  const [f] = await db()
    .insert(families)
    .values({ guardian, recovery: guardian, account: getAddress(`0x${"a1".repeat(20)}`), settlement: getAddress(`0x${"a2".repeat(20)}`), setupStep: 6, fundTx: hash })
    .returning();
  createdFamilies.push(f!.id);
  return f!;
}

type Insert = typeof payments.$inferInsert;

async function row(values: Partial<Insert>) {
  const [r] = await db()
    .insert(payments)
    .values({ source: "owner", rawInput: "pipeline.db.test fixture", ...values })
    .returning();
  created.push(r!.id);
  return r!;
}

function fakeDeps(overrides: Partial<Deps> = {}): Deps {
  const unexpected = (name: string) => vi.fn(async () => {
    throw new Error(`unexpected call: ${name}`);
  });
  return {
    extract: unexpected("extract"),
    resolvePayee: unexpected("resolvePayee"),
    quotePayout: unexpected("quotePayout"),
    sendRequest: unexpected("sendRequest"),
    readRequestOutcome: unexpected("readRequestOutcome"),
    requestStatus: unexpected("requestStatus"),
    sendPolicyApproval: unexpected("sendPolicyApproval"),
    readApprovalOutcome: unexpected("readApprovalOutcome"),
    submitApproval: unexpected("submitApproval"),
    ...overrides,
  } as Deps;
}

const payee: Payee = {
  ref: "alice.team.getbouncer.eth",
  ensName: "alice.team.getbouncer.eth",
  address: alice,
  isGuestName: true,
  allowlisted: true,
  autoLimitUnits: 500_000_000n,
  payoutToken: alice, // unused by the faked quote
  preferenceNote: "",
  node: `0x${"00".repeat(32)}`,
};

/** An approval for request `txId` paying `recipient`; only those two fields are checked before signing. */
function metaTx(txId: bigint, recipient: `0x${string}`): UnsignedMetaTx {
  const zero = `0x${"00".repeat(32)}` as Hex;
  return {
    txRecord: {
      txId, releaseTime: 0n, status: 1, message: zero, resultHash: zero,
      params: { requester: alice, target: chain.account, value: 0n, gasLimit: 0n, operationType: zero, executionSelector: "0x00000000", executionParams: "0x" },
      payment: { recipient, nativeTokenAmount: 0n, erc20TokenAddress: alice, erc20TokenAmount: 1n },
    },
    params: { chainId: BigInt(chain.id), nonce: 0n, handlerContract: chain.account, handlerSelector: "0x00000000", action: 0, deadline: 0n, maxGasPrice: 0n, signer: alice },
    message: zero, signature: "0x", data: "0x",
  };
}

describe.skipIf(!enabled)("pipeline against Postgres", { timeout: 60_000 }, () => {
  afterEach(async () => {
    if (created.length) await db().delete(payments).where(inArray(payments.id, created.splice(0)));
    if (createdFamilies.length) await db().delete(families).where(inArray(families.id, createdFamilies.splice(0)));
  });

  it("counts a failing step in its own transaction and stops at the attempt limit", async () => {
    const r = await row({ state: "REQUESTED", bloxTxId: 999_999n, lane: "green", attempts: 4 });
    const deps = fakeDeps({ requestStatus: vi.fn(async () => { throw new Error("rpc down"); }) });

    const first = await advance(r.id, deps);
    expect(first).toMatchObject({ state: "REQUESTED", attempts: 5, errorDetail: copy.failures.retrying });
    expect(first!.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());

    await db().update(payments).set({ nextAttemptAt: new Date(0) }).where(inArray(payments.id, [r.id]));
    expect(await advance(r.id, deps)).toMatchObject({ state: "NEEDS_ATTENTION", errorCode: "STEP_FAILED", errorDetail: copy.failures.stopped });
  });

  it("stops a non-USD invoice to a guest before pricing it, instead of paying the number as if it were USD", async () => {
    const extracted: Extraction = {
      payTo: payee.ref, payToKind: "ens_name", payeeName: "Alice", amount: "20.00", currency: "EUR",
      invoiceRef: "INV-EUR", rationale: "", flags: [],
    };
    const r = await row({ state: "EXTRACTED", extracted, payeeRef: payee.ensName });
    // quotePayout and sendRequest are not faked: reaching either would throw and fail this test.
    const deps = fakeDeps({ resolvePayee: vi.fn(async () => ({ ok: true as const, payee })) });

    const after = await advance(r.id, deps);
    expect(after).toMatchObject({ state: "NEEDS_ATTENTION", errorCode: "UNSUPPORTED_CURRENCY", errorDetail: copy.resolution.unsupportedCurrency("EUR") });
    expect(after!.requestTx).toBeNull();
  });

  it("never stores a raw error, which can carry the RPC URL and its API key, where the public view reads it", async () => {
    const r = await row({ state: "REQUESTED", bloxTxId: 999_997n, lane: "green" });
    const leaky = new Error("HTTP request failed.\n\nURL: https://eth-sepolia.example.com/v2/SECRET_KEY_123");
    const deps = fakeDeps({ requestStatus: vi.fn(async () => { throw leaky; }) });

    const after = await advance(r.id, deps);
    expect(after!.errorDetail).not.toContain("SECRET_KEY_123");
    expect(after!.errorDetail).not.toContain("http");
  });

  it("re-checks an unmined transaction later, and gives up on one unmined for 10 minutes", async () => {
    const deps = fakeDeps({ readRequestOutcome: vi.fn(async () => ({ kind: "pending" as const })) });

    const fresh = await row({ state: "REQUEST_SENT", requestTx: hash });
    const waited = await advance(fresh.id, deps);
    expect(waited!.state).toBe("REQUEST_SENT");
    expect(waited!.nextAttemptAt.getTime()).toBeGreaterThan(Date.now()); // moved to the back of the sweep queue

    const stale = await row({ state: "REQUEST_SENT", requestTx: hash, updatedAt: new Date(Date.now() - 11 * 60_000) });
    expect(await advance(stale.id, deps)).toMatchObject({ state: "NEEDS_ATTENTION", errorCode: "TX_NOT_MINED", errorDetail: copy.failures.notMined(10) });
  });

  it("does not approve again a request that already settled on-chain", async () => {
    const r = await row({ state: "REQUESTED", bloxTxId: 999_998n, lane: "green" });
    const deps = fakeDeps({ requestStatus: vi.fn(async () => TxStatus.COMPLETED) });
    expect(await advance(r.id, deps)).toMatchObject({ state: "SETTLED" });
    expect(deps.sendPolicyApproval).not.toHaveBeenCalled();
  });

  it("waits while another approval is in flight", async () => {
    await row({ state: "APPROVAL_SENT", bloxTxId: 999_997n, approveTx: hash, lane: "green" });
    const r = await row({ state: "REQUESTED", bloxTxId: 999_996n, lane: "green" });
    const deps = fakeDeps({ requestStatus: vi.fn(async () => TxStatus.PENDING) });
    expect(await advance(r.id, deps)).toMatchObject({ state: "REQUESTED" });
    expect(deps.sendPolicyApproval).not.toHaveBeenCalled();
  });

  it("returns a held payment to the owner when their approval reverts", async () => {
    const r = await row({ state: "APPROVAL_SENT", bloxTxId: 999_995n, approveTx: hash, lane: "amber" });
    const deps = fakeDeps({
      readApprovalOutcome: vi.fn(async () => ({ kind: "reverted" as const, reason: { name: "X", args: [], summary: "reverted" } })),
    });
    expect(await advance(r.id, deps)).toMatchObject({ state: "AWAITING_OWNER", errorCode: "APPROVAL_REVERTED" });
  });

  it("counts payments already classified green toward the daily auto-approve cap", async () => {
    // 900 USD classified green but not yet sent; a 400 USD invoice within the payee's 500 limit must not go green.
    await row({ state: "RESOLVED", lane: "green", amountUsdUnits: 900_000_000n });
    const r = await row({
      state: "EXTRACTED",
      extracted: { payTo: "alice.team.getbouncer.eth", payToKind: "ens_name", payeeName: "Alice", amount: "400", currency: "USD", invoiceRef: "T-1", rationale: "", flags: [] },
    });
    const deps = fakeDeps({
      resolvePayee: vi.fn(async () => ({ ok: true as const, payee })),
      quotePayout: vi.fn(async (units: bigint) => ({ tokenIn: alice, tokenOut: alice, amountOut: units, maxIn: units, expectedIn: units })),
    });
    const out = await advance(r.id, deps);
    expect(out).toMatchObject({ state: "RESOLVED", lane: "amber" });
    expect(out!.policyReasons).toContain(copy.policyReasons.dailyCap);
  });

  it("keeps each family's daily auto-approve budget separate", async () => {
    // The demo family has spent 900 of its 1,000 today; another family's 400 is measured against its own budget.
    await row({ state: "RESOLVED", lane: "green", amountUsdUnits: 900_000_000n });
    const f = await family(privateKeyToAccount(generatePrivateKey()).address);
    const r = await row({
      familyId: f.id,
      state: "EXTRACTED",
      extracted: { payTo: "alice.team.getbouncer.eth", payToKind: "ens_name", payeeName: "Alice", amount: "400", currency: "USD", invoiceRef: "T-2", rationale: "", flags: [] },
    });
    const resolvePayee = vi.fn(async () => ({ ok: true as const, payee }));
    const deps = fakeDeps({
      resolvePayee,
      quotePayout: vi.fn(async (units: bigint) => ({ tokenIn: alice, tokenOut: alice, amountOut: units, maxIn: units, expectedIn: units })),
    });
    expect(await advance(r.id, deps)).toMatchObject({ state: "RESOLVED", lane: "green" });
    // And the payee was checked against that family's account and guest list, not the demo's.
    expect(resolvePayee).toHaveBeenCalledWith("alice.team.getbouncer.eth", expect.objectContaining({ id: f.id, account: f.account, guardian: f.guardian }));
  });

  it("pages payments newest first without repeating or skipping one", async () => {
    // Fresh rows are the newest in the table, so the first pages are exactly these, whatever else is stored.
    const mine = [];
    for (let i = 0; i < 3; i++) mine.push((await row({ state: "SETTLED" })).id);
    const first = await paymentsPage(2, null, null);
    const second = await paymentsPage(2, first.rows.at(-1)!.id, null);
    expect(first.rows.map((p) => p.id)).toEqual([mine[2], mine[1]]);
    expect(first.hasOlder).toBe(true);
    expect(second.rows[0]!.id).toBe(mine[0]);
    expect(await paymentsPage(2, "not-an-id", null)).toEqual(first);
  });

  describe("owner approval", () => {
    const ownerKey = process.env.OWNER_PRIVATE_KEY as Hex | undefined;
    const sign = (key: Hex, mt: UnsignedMetaTx) => privateKeyToAccount(key).signTypedData(approvalTypedData(mt, chain.id, chain.account));

    it("refuses an approval that is not signed by the owner, and sends nothing", async () => {
      const r = await row({ state: "AWAITING_OWNER", bloxTxId: 999_990n, lane: "amber", payeeAddress: alice });
      const mt = metaTx(999_990n, alice);
      const deps = fakeDeps();
      expect(await approveByOwner(r.id, mt, await sign(generatePrivateKey(), mt), deps)).toEqual({ ok: false, status: 403, reason: copy.approval.notOwner });
      expect(deps.submitApproval).not.toHaveBeenCalled();
    });

    it("refuses an approval that pays someone other than the held payment's payee", async () => {
      const r = await row({ state: "AWAITING_OWNER", bloxTxId: 999_989n, lane: "amber", payeeAddress: alice });
      const mt = metaTx(999_989n, getAddress(`0x${"11".repeat(20)}`));
      const deps = fakeDeps();
      expect(await approveByOwner(r.id, mt, await sign(generatePrivateKey(), mt), deps)).toMatchObject({ ok: false, status: 400 });
      expect(deps.submitApproval).not.toHaveBeenCalled();
    });

    it("takes a family's approval only from that family's guardian, never from the demo owner", async () => {
      const guardianKey = generatePrivateKey();
      const f = await family(privateKeyToAccount(guardianKey).address);
      const r = await row({ familyId: f.id, state: "AWAITING_OWNER", bloxTxId: 999_987n, lane: "amber", payeeAddress: alice });
      const mt = metaTx(999_987n, alice);
      const signFor = (key: Hex) => privateKeyToAccount(key).signTypedData(approvalTypedData(mt, chain.id, f.account as `0x${string}`));
      const deps = fakeDeps({ submitApproval: vi.fn(async () => hash) });
      if (ownerKey) expect(await approveByOwner(r.id, mt, await signFor(ownerKey), deps)).toMatchObject({ ok: false, status: 403 });
      expect(await approveByOwner(r.id, mt, await signFor(generatePrivateKey()), deps)).toMatchObject({ ok: false, status: 403 });
      expect(deps.submitApproval).not.toHaveBeenCalled();
      expect(await approveByOwner(r.id, mt, await signFor(guardianKey), deps)).toEqual({ ok: true, tx: hash });
      expect(deps.submitApproval).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ account: f.account }));
    });

    it.skipIf(!ownerKey)("sends the owner's approval once and records it", async () => {
      const r = await row({ state: "AWAITING_OWNER", bloxTxId: 999_988n, lane: "amber", payeeAddress: alice });
      const mt = metaTx(999_988n, alice);
      const deps = fakeDeps({ submitApproval: vi.fn(async () => hash) });
      expect(await approveByOwner(r.id, mt, await sign(ownerKey!, mt), deps)).toEqual({ ok: true, tx: hash });
      expect(deps.submitApproval).toHaveBeenCalledTimes(1);
      const [after] = await db().select().from(payments).where(inArray(payments.id, [r.id]));
      expect(after).toMatchObject({ state: "APPROVAL_SENT", approveTx: hash });
    });
  });
});
