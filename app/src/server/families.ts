import "server-only";
import { eq, isNull, sql } from "drizzle-orm";
import { formatUnits, getAddress, isAddressEqual, recoverTypedDataAddress, type Address, type Hex } from "viem";
import { approvalTypedData, type UnsignedMetaTx } from "@/lib/approval-typed-data";
import { toJsonSafe } from "@/lib/json";
import { familySetupAbi } from "./abi/familySetup";
import { publicClient } from "./chain";
import { chain, ensConfig, familyConfig, tokens } from "./config";
import { db, type Db, type Tx } from "./db/client";
import { families } from "./db/schema";
import { demoFamily, stageOf, toFamily, type Family, type FamilyRow } from "./family";
import {
  addPayeeStep,
  appliedSetupSteps,
  deployFamilyContracts,
  deployMemberResolver,
  fundFamily,
  registerMemberName,
  setupStep,
  submitStep,
  unsignedStep,
  type SetupStep,
} from "./family-chain";

/*
 * Self-serve families. The server deploys, pays gas and keeps track of progress; every step that sets the account's
 * rules or adds a payee is signed by the guardian's wallet, checked here, and checked again by the account on-chain.
 */

let setupStepsCache: number | undefined;

/** How many setup steps a new account needs, as the deployed FamilySetup contract defines it. */
export async function setupStepCount(): Promise<number> {
  return (setupStepsCache ??= Number(
    await publicClient().readContract({ address: chain.familySetup, abi: familySetupAbi, functionName: "SETUP_STEPS" }),
  ));
}

/** What the family screens show about setup and payouts, all from config and the deployments. */
export async function familySettings() {
  const spend = tokens[chain.mUSDC]!;
  const whole = (units: bigint) => Number(formatUnits(units, spend.decimals)).toLocaleString("en-US");
  return {
    guestParent: ensConfig.guestParent,
    steps: await setupStepCount(),
    spendSymbol: spend.symbol,
    funding: whole(familyConfig.fundingUnits),
    cap: whole(familyConfig.settlementAllowanceUnits),
    payoutTokens: Object.entries(tokens).map(([address, t]) => ({ address: address as Address, symbol: t.symbol, converted: address !== chain.mUSDC })),
  };
}

export type FamilySettings = Awaited<ReturnType<typeof familySettings>>;

type Row = FamilyRow;

export type FamilyStatus =
  | { stage: "none" }
  | { stage: "configuring"; family: Row; nextStep: number }
  | { stage: "ready"; family: Row };

export async function familyRow(guardian: Address): Promise<Row | null> {
  const [f] = await db().select().from(families).where(eq(families.guardian, getAddress(guardian)));
  return f ?? null;
}

export function statusOf(f: Row | null): FamilyStatus {
  const stage = stageOf(f);
  if (stage === "none" || !f) return { stage: "none" };
  return stage === "ready" ? { stage, family: f } : { stage, family: f, nextStep: f.setupStep };
}

/** How a family is found: a payment's family id (null = the demo family), a guardian's wallet, or an account. */
export type FamilyKey = { id: string | null } | { guardian: Address } | { account: Address };

/**
 * The family `key` names, once it is ready to pay anyone; null otherwise. The demo family is matched by its null id,
 * its owner's wallet or its account; every other family comes from its stored row, under the one readiness rule.
 */
export async function findFamily(key: FamilyKey, tx: Tx | Db = db()): Promise<Family | null> {
  const demo = demoFamily();
  if ("id" in key) {
    if (key.id === null) return demo;
    const [row] = await tx.select().from(families).where(eq(families.id, key.id));
    return toFamily(row ?? null);
  }
  if ("guardian" in key) {
    if (isAddressEqual(key.guardian, demo.guardian)) return demo;
    const [row] = await tx.select().from(families).where(eq(families.guardian, getAddress(key.guardian)));
    return toFamily(row ?? null);
  }
  if (isAddressEqual(key.account, demo.account)) return demo;
  const [row] = await tx.select().from(families).where(sql`lower(${families.account}) = ${key.account.toLowerCase()}`);
  return toFamily(row ?? null);
}

/** `findFamily` for a payment's own family, which must exist: a payment is only created for a ready family. */
export async function familyOfPayment(familyId: string | null, tx: Tx | Db = db()): Promise<Family> {
  const f = await findFamily({ id: familyId }, tx);
  if (!f) throw new Error(`family ${familyId} is not ready`);
  return f;
}

export type CreateResult = { ok: true; family: Row } | { ok: false; reason: "exists" | "demo-owner" | "same-recovery" };

/**
 * Deploys a family's account and Settlement. The guardian's row is inserted first, so the unique guardian column
 * stops a second family; a row whose deployment failed has no account and is deployed again on the next try.
 */
export async function createFamily(guardian: Address, recovery: Address, ipHash: string | null): Promise<CreateResult> {
  guardian = getAddress(guardian);
  recovery = getAddress(recovery);
  if (isAddressEqual(guardian, demoFamily().guardian)) return { ok: false, reason: "demo-owner" };
  // BouncerAccount requires owner and recovery to differ.
  if (isAddressEqual(guardian, recovery)) return { ok: false, reason: "same-recovery" };
  const [claimed] = await db()
    .insert(families)
    .values({ guardian, recovery, ipHash })
    .onConflictDoUpdate({ target: families.guardian, set: { recovery }, where: isNull(families.account) })
    .returning();
  if (!claimed) return { ok: false, reason: "exists" };
  const d = await deployFamilyContracts(guardian, recovery);
  const [row] = await db()
    .update(families)
    .set({ account: d.account, settlement: d.settlement, deployTxs: d.txs })
    .where(eq(families.id, claimed.id))
    .returning();
  return { ok: true, family: row! };
}

export type PreparedStep = { index: number; kind: number; metaTx: UnsignedMetaTx };

/** What the guardian's setup screen shows: where setup is, and the next step to sign (JSON-safe). */
export async function setupView(guardian: Address) {
  const steps = await setupStepCount();
  const status = statusOf(await familyRow(guardian));
  if (status.stage === "none") return { stage: "none" as const };
  const f = status.family;
  const next = status.stage === "configuring" ? await prepareSetupStep(f) : null;
  // Every step is on-chain but the row missed it (a lost response, or funding failed): finish now.
  if (status.stage === "configuring" && !next) {
    await recordProgress(f, steps, null);
    if (!f.fundTx) await db().update(families).set({ fundTx: await fundFamily(f.account as Address) }).where(eq(families.id, f.id));
    return setupView(guardian);
  }
  return {
    stage: status.stage,
    family: { account: f.account as Address, settlement: f.settlement, recovery: f.recovery, setupStep: next?.index ?? f.setupStep, setupTxs: f.setupTxs, fundTx: f.fundTx },
    next: next ? toJsonSafe(next) : null,
  };
}

/** The family's contracts, once deployed. */
function contractsOf(f: Row) {
  return f.account && f.settlement ? { account: f.account as Address, settlement: f.settlement as Address } : null;
}

/** The next setup step for the guardian's wallet to sign, or null when setup is complete. Progress is read on-chain. */
export async function prepareSetupStep(f: Row): Promise<PreparedStep | null> {
  const contracts = contractsOf(f);
  if (!contracts) return null;
  const steps = await setupStepCount();
  const index = await appliedSetupSteps(contracts.account, f.guardian as Address, steps);
  if (index >= steps) return null;
  const step = await setupStep(index, contracts);
  return { index, kind: step.kind, metaTx: await unsignedStep(contracts.account, step, f.guardian as Address) };
}

export type SubmitResult = { ok: true; tx: Hex; done: boolean } | { ok: false; status: 400 | 403 | 409 | 502; reason: string };

/**
 * Checks a signed meta-transaction is exactly `expected`, signed by the guardian for this family's account. The
 * account verifies the signature again; this check keeps the broadcaster from paying for anything else.
 */
export async function checkSigned(
  account: Address,
  guardian: Address,
  expected: SetupStep,
  mt: UnsignedMetaTx,
  signature: Hex,
): Promise<string | null> {
  const p = mt.txRecord.params;
  const same =
    isAddressEqual(p.target, expected.target) &&
    p.operationType.toLowerCase() === expected.operationType.toLowerCase() &&
    p.executionSelector.toLowerCase() === expected.executionSelector.toLowerCase() &&
    p.executionParams.toLowerCase() === expected.params.toLowerCase() &&
    mt.params.handlerSelector.toLowerCase() === expected.handlerSelector.toLowerCase() &&
    isAddressEqual(mt.params.handlerContract, account) &&
    isAddressEqual(mt.params.signer, guardian);
  if (!same) return "This signature is for a different step. Reload and try again.";
  const signer = await recoverTypedDataAddress({ ...approvalTypedData(mt, chain.id, account), signature });
  if (!isAddressEqual(signer, guardian)) return "Signed by a different wallet than this family's guardian.";
  return null;
}

/**
 * Submits setup step `index`, signed by the guardian, if it is the step the account needs next (read on-chain, so a
 * retry after a lost response cannot apply a step twice). After the last step, sends the starting mUSDC once.
 */
export async function submitSetupStep(guardian: Address, index: number, mt: UnsignedMetaTx, signature: Hex): Promise<SubmitResult> {
  const f = await familyRow(guardian);
  const contracts = f && contractsOf(f);
  if (!f || !contracts) return { ok: false, status: 409, reason: "Start your family first." };
  const steps = await setupStepCount();
  const applied = await appliedSetupSteps(contracts.account, f.guardian as Address, steps);
  if (index !== applied) {
    await recordProgress(f, applied, null);
    return { ok: false, status: 409, reason: "That step is already done. Reload to continue." };
  }
  const expected = await setupStep(index, contracts);
  const wrong = await checkSigned(contracts.account, f.guardian as Address, expected, mt, signature);
  if (wrong) return { ok: false, status: 403, reason: wrong };
  const r = await submitStep(contracts.account, expected.kind, { ...mt, signature });
  if (!r.completed) return { ok: false, status: 502, reason: "The account did not apply this step. Try signing it again." };
  const next = index + 1;
  await recordProgress(f, next, r.hash);
  if (next === steps && !f.fundTx) {
    const fundTx = await fundFamily(contracts.account);
    await db().update(families).set({ fundTx }).where(eq(families.id, f.id));
  }
  return { ok: true, tx: r.hash, done: next === steps };
}

/** Mirrors on-chain progress into the row (which only decides which screen to show). */
async function recordProgress(f: Row, setupStep: number, tx: Hex | null) {
  await db()
    .update(families)
    .set({ setupStep, ...(tx ? { setupTxs: sql`${families.setupTxs} || ${JSON.stringify([tx])}::jsonb` } : {}) })
    .where(eq(families.id, f.id));
}

export type NewMember = { label: string; address: Address; payoutToken: Address; autoLimitUsd: string };

/**
 * Gives a new person their ENS name: a resolver administered by the guardian, holding their address, payout token
 * and automatic-payment limit, and the name `<label>.<guest parent>` owned by the guardian. Registration cannot
 * take a name someone already holds. Returns the allowlist step for the guardian to sign next.
 */
export async function addMember(f: Family, m: NewMember): Promise<{ name: string; step: PreparedStep }> {
  const name = `${m.label}.${ensConfig.guestParent}`;
  const { resolver } = await deployMemberResolver(f.guardian, { name, address: m.address, payoutToken: m.payoutToken, autoLimitUsd: m.autoLimitUsd });
  await registerMemberName(m.label, f.guardian, resolver);
  return { name, step: await prepareAllowStep(f, m.address) };
}

/** The step that adds `payee` to the family's allowlist, for the guardian to sign. */
export async function prepareAllowStep(f: Family, payee: Address): Promise<PreparedStep> {
  const step = await addPayeeStep(f.account, payee);
  return { index: -1, kind: step.kind, metaTx: await unsignedStep(f.account, step, f.guardian) };
}

/** Submits the guardian-signed allowlist addition for `payee`. */
export async function submitAllowStep(f: Family, payee: Address, mt: UnsignedMetaTx, signature: Hex): Promise<SubmitResult> {
  const expected = await addPayeeStep(f.account, payee);
  const wrong = await checkSigned(f.account, f.guardian, expected, mt, signature);
  if (wrong) return { ok: false, status: 403, reason: wrong };
  const r = await submitStep(f.account, expected.kind, { ...mt, signature });
  if (!r.completed) return { ok: false, status: 502, reason: "The account did not add this person. Try signing again." };
  return { ok: true, tx: r.hash, done: true };
}

