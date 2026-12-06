import "server-only";
import { and, asc, count, eq, gte, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import { isAddressEqual, recoverTypedDataAddress, zeroHash, type Address, type Hash, type Hex } from "viem";
import { copy } from "@/content/copy";
import { approvalTypedData, type UnsignedMetaTx } from "@/lib/approval-typed-data";
import { invoiceIdFor } from "@/lib/invoice-id";
import { toJsonSafe } from "@/lib/json";
import { isMoving, movingStates, type PaymentState } from "@/lib/payment-states";
import { classify, parseUsdAmount, type Lane } from "@/lib/policy";
import { PUBLIC_MAX_USD } from "@/lib/settings";
import { chain, limits, pipeline as pacing } from "./config";
import { db, type Db, type Tx } from "./db/client";
import { lock } from "./db/locks";
import { families, paymentEvents, payments } from "./db/schema";
import { resolvePayee, type Payee } from "./directory";
import { demoFamily, type Family } from "./family";
import { extract } from "./extractor";
import { quotePayout } from "./pricing";
import * as treasury from "./treasury";

type Row = typeof payments.$inferSelect;

export type Deps = {
  extract: typeof extract;
  resolvePayee: typeof resolvePayee;
  quotePayout: typeof quotePayout;
  sendRequest: typeof treasury.sendRequest;
  readRequestOutcome: typeof treasury.readRequestOutcome;
  requestStatus: typeof treasury.requestStatus;
  sendPolicyApproval: typeof treasury.sendPolicyApproval;
  readApprovalOutcome: typeof treasury.readApprovalOutcome;
  submitApproval: typeof treasury.submitApproval;
};

const realDeps: Deps = {
  extract,
  resolvePayee,
  quotePayout,
  sendRequest: treasury.sendRequest,
  readRequestOutcome: treasury.readRequestOutcome,
  requestStatus: treasury.requestStatus,
  sendPolicyApproval: treasury.sendPolicyApproval,
  readApprovalOutcome: treasury.readApprovalOutcome,
  submitApproval: treasury.submitApproval,
};

/**
 * Advisory-lock keys, held until commit: one in-flight broadcast per hot signer key so nonces never race, and one
 * policy decision at a time so concurrent classifications cannot each spend the same daily auto-approve budget.
 */
type Update = Partial<typeof payments.$inferInsert>;
type StepResult = { to: PaymentState; set?: Update; detail?: Record<string, unknown> } | { stay: true };

/**
 * Moves one payment forward by at most one action, under a row lock, recording the transition in the same
 * transaction. Never waits for the chain: a step that sends a transaction stores the hash and returns, and a later
 * call reads the receipt. Called from the status poll and from the intake request.
 *
 * A step that throws rolls its transaction back (Postgres cannot continue an aborted one), and the failure is then
 * counted in a transaction of its own: retried with backoff, and stopped at `pacing.maxAttempts`.
 */
export async function advance(id: string, deps: Deps = realDeps): Promise<Row | null> {
  try {
    return await db().transaction(async (tx) => {
      const [row] = await tx.select().from(payments).where(eq(payments.id, id)).for("update", { skipLocked: true });
      if (!row) return (await tx.select().from(payments).where(eq(payments.id, id)))[0] ?? null;
      if (!isMoving(row.state) || row.nextAttemptAt > new Date()) return row;
      const result = await step(tx, row, deps);
      if ("stay" in result) return recheckLater(tx, row);
      return transition(tx, row, result.to, { ...result.set, attempts: 0 }, result.detail);
    });
  } catch (err) {
    return recordFailure(id, err);
  }
}

/**
 * Records a failed step. `errorDetail` is public (the payment view returns it), and raw errors can carry the RPC URL
 * with its API key, so it gets fixed copy; the raw error goes to the server log, keyed by payment id.
 */
async function recordFailure(id: string, err: unknown): Promise<Row | null> {
  console.error(`[pipeline] step failed for payment ${id}:`, err);
  return db().transaction(async (tx) => {
    const [row] = await tx.select().from(payments).where(eq(payments.id, id)).for("update");
    if (!row || !isMoving(row.state)) return row ?? null;
    const attempts = row.attempts + 1;
    if (attempts >= pacing.maxAttempts) {
      return transition(tx, row, "NEEDS_ATTENTION", { attempts, errorCode: "STEP_FAILED", errorDetail: copy.failures.stopped });
    }
    const backoffMs = Math.min(pacing.backoffMaxMs, pacing.backoffBaseMs * 2 ** row.attempts);
    const [updated] = await tx
      .update(payments)
      .set({ attempts, nextAttemptAt: new Date(Date.now() + backoffMs), errorDetail: copy.failures.retrying })
      .where(eq(payments.id, row.id))
      .returning();
    return updated ?? row;
  });
}

/** Nothing to do yet: move this row to the back of the sweep queue. `updatedAt` stays the time of the last transition. */
async function recheckLater(tx: Tx, row: Row): Promise<Row> {
  const [updated] = await tx
    .update(payments)
    .set({ nextAttemptAt: new Date(Date.now() + pacing.recheckMs) })
    .where(eq(payments.id, row.id))
    .returning();
  return updated ?? row;
}

async function transition(tx: Tx, row: Row, to: PaymentState, set: Update, detail?: Record<string, unknown>) {
  const [updated] = await tx
    .update(payments)
    .set({ ...set, state: to, updatedAt: new Date(), nextAttemptAt: new Date() })
    .where(eq(payments.id, row.id))
    .returning();
  await tx.insert(paymentEvents).values({ paymentId: row.id, fromState: row.state, toState: to, detail: detail ?? null });
  return updated ?? row;
}

/** A sent transaction that has not been mined: wait, unless it has been too long (dropped or replaced). */
function waitForMining(row: Row, hash: string | null): StepResult {
  if (Date.now() - row.updatedAt.getTime() < pacing.stuckAfterMs) return { stay: true };
  const minutes = Math.round(pacing.stuckAfterMs / 60_000);
  return { to: "NEEDS_ATTENTION", set: { errorCode: "TX_NOT_MINED", errorDetail: copy.failures.notMined(minutes) }, detail: { tx: hash } };
}

/** The family a payment belongs to: its own account and guardian, or the demo family. */
export async function familyFor(tx: Tx | Db, familyId: string | null): Promise<Family> {
  if (!familyId) return demoFamily();
  const [f] = await tx.select().from(families).where(eq(families.id, familyId));
  if (!f?.account || !f.settlement) throw new Error(`family ${familyId} has no deployed account`);
  return { id: f.id, account: f.account as Address, settlement: f.settlement as Address, guardian: f.guardian as Address };
}

async function step(tx: Tx, row: Row, deps: Deps): Promise<StepResult> {
  const family = await familyFor(tx, row.familyId);
  switch (row.state) {
    case "RECEIVED": {
      const r = await deps.extract(row.rawInput);
      if (!r.ok) {
        if (r.retryable) throw new Error(r.reason);
        return { to: "EXTRACTION_REFUSED", set: { errorCode: "EXTRACTION_REFUSED", errorDetail: r.reason } };
      }
      return { to: "EXTRACTED", set: { extracted: r.extraction, payeeRef: r.extraction.payTo }, detail: { usage: r.usage } };
    }

    case "EXTRACTED":
      return resolveAndPrice(tx, row, deps, family);

    case "RESOLVED": {
      // Known gap: if the commit after this broadcast fails, the retry sends a second request. It
      // cannot pay twice: both carry the same invoiceId and Settlement refuses a repeat.
      await lock(tx, "agent");
      const sent = await deps.sendRequest({
        invoiceId: row.invoiceId as Hex,
        payee: row.payeeAddress as Address,
        tokenIn: row.tokenIn as Address,
        tokenOut: row.tokenOut as Address,
        amountOut: row.amountOut!,
        maxIn: row.maxIn!,
        payeeNode: row.payee?.node ?? zeroHash,
      }, family);
      return { to: "REQUEST_SENT", set: { requestTx: sent.hash, refusal: toJsonSafe(sent.predictedRefusal) }, detail: { tx: sent.hash } };
    }

    case "REQUEST_SENT": {
      const out = await deps.readRequestOutcome(row.requestTx as Hash, row.refusal, family);
      if (out.kind === "pending") return waitForMining(row, row.requestTx);
      if (out.kind === "refused") {
        return { to: "REJECTED_ONCHAIN", set: { refusal: toJsonSafe(out.reason), errorCode: out.reason.name }, detail: { reason: out.reason.name } };
      }
      const next: PaymentState = row.lane === "green" ? "REQUESTED" : "AWAITING_OWNER";
      return { to: next, set: { bloxTxId: out.txId, refusal: null }, detail: { txId: out.txId.toString() } };
    }

    case "REQUESTED": {
      await lock(tx, "broadcaster");
      // Re-entrant: if an earlier approval already went through (and only its bookkeeping was lost), do not send again.
      const status = await deps.requestStatus(row.bloxTxId!, family);
      if (status === treasury.TxStatus.COMPLETED) return { to: "SETTLED", detail: { note: "already settled on-chain" } };
      if (status === treasury.TxStatus.FAILED) return { to: "FAILED_INNER", set: { errorCode: "INNER_FAILED" } };
      if (status !== treasury.TxStatus.PENDING) {
        return { to: "NEEDS_ATTENTION", set: { errorCode: `RECORD_STATUS_${status}`, errorDetail: copy.failures.unexpectedRecord } };
      }
      // One approval in flight at a time: meta-transaction nonces are per signer and read from chain state.
      if (await approvalInFlight(tx, row.id)) return { stay: true };
      const hash = await deps.sendPolicyApproval(row.bloxTxId!, family);
      return { to: "APPROVAL_SENT", set: { approveTx: hash }, detail: { tx: hash, approver: "policy" } };
    }

    case "APPROVAL_SENT": {
      const out = await deps.readApprovalOutcome(row.approveTx as Hash, row.bloxTxId!, family);
      switch (out.kind) {
        case "pending":
          return waitForMining(row, row.approveTx);
        case "settled":
          return { to: "SETTLED" };
        case "failed_inner":
          return { to: "FAILED_INNER", set: { refusal: toJsonSafe(out.reason), errorCode: out.reason?.name ?? "INNER_FAILED" } };
        case "reverted": {
          // The request is still pending on-chain, so it can be approved again: the owner retries from the desk; the
          // policy key retries once.
          const set = { refusal: toJsonSafe(out.reason), errorCode: "APPROVAL_REVERTED", errorDetail: out.reason.summary };
          if (row.lane === "amber") return { to: "AWAITING_OWNER", set };
          if (row.errorCode !== "APPROVAL_REVERTED") return { to: "REQUESTED", set };
          return { to: "NEEDS_ATTENTION", set };
        }
        case "unexpected":
          return { to: "NEEDS_ATTENTION", set: { errorCode: `RECORD_STATUS_${out.status}`, errorDetail: copy.failures.unexpectedRecord } };
      }
    }

    default:
      return { stay: true };
  }
}

async function resolveAndPrice(tx: Tx, row: Row, deps: Deps, family: Family): Promise<StepResult> {
  const e = row.extracted;
  if (!e) throw new Error(`payment ${row.id} reached pricing without an extraction`);
  const amountUnits = parseUsdAmount(e.amount);
  // Any payee text goes to resolution, which explains what is wrong with it; only an empty payee is "no payee".
  if (!e.payTo.trim()) {
    return { to: "UNRESOLVABLE_PAYEE", set: { errorCode: "NO_PAYEE", errorDetail: copy.resolution.noPayee } };
  }
  if (amountUnits === null) {
    return { to: "NEEDS_ATTENTION", set: { errorCode: "AMOUNT_UNCLEAR", errorDetail: copy.resolution.amountUnclear(e.amount) } };
  }
  const resolution = await deps.resolvePayee(e.payTo, family);
  if (!resolution.ok) return { to: "UNRESOLVABLE_PAYEE", set: { errorCode: "UNRESOLVABLE_PAYEE", errorDetail: resolution.reason } };
  const payee = resolution.payee;

  // Amounts are paid as USD. A guest's invoice in another currency stops here rather than paying its number as USD.
  // A stranger's still goes to the chain: the refusal is the proof, and nothing can be paid either way.
  if (payee.allowlisted && e.currency.trim().toUpperCase() !== "USD") {
    return {
      to: "NEEDS_ATTENTION",
      set: {
        ...payeeColumns(payee),
        errorCode: "UNSUPPORTED_CURRENCY",
        errorDetail: copy.resolution.unsupportedCurrency(e.currency.trim().toUpperCase()),
      },
    };
  }

  if (row.source === "public" && payee.allowlisted && amountUnits > parseUsdAmount(PUBLIC_MAX_USD)!) {
    return {
      to: "OVER_PUBLIC_LIMIT",
      set: { ...payeeColumns(payee), amountUsdUnits: amountUnits, errorCode: "OVER_PUBLIC_LIMIT" },
    };
  }

  // Paying someone the chain will refuse needs no conversion; the request is sent so the refusal is on-chain proof.
  const quote = await deps.quotePayout(amountUnits, payee.allowlisted ? payee.payoutToken : chain.mUSDC);

  // Held until commit, so the next classification sees this one's spend.
  await lock(tx, "autoBudget");
  const decision = classify({
    source: row.source,
    isGuest: payee.allowlisted,
    currency: e.currency,
    amountUnits,
    autoLimitUnits: payee.autoLimitUnits,
    autoApprovedTodayUnits: await autoApprovedToday(tx, row.familyId),
    dailyAutoCapUnits: parseUsdAmount(limits.dailyAutoCapUsd)!,
    flags: e.flags,
  });
  const lane: Lane = decision.lane;

  return {
    to: "RESOLVED",
    set: {
      ...payeeColumns(payee),
      amountUsdUnits: amountUnits,
      tokenIn: quote.tokenIn,
      tokenOut: quote.tokenOut,
      amountOut: quote.amountOut,
      maxIn: quote.maxIn,
      invoiceId: invoiceIdFor({ source: row.source, paymentId: row.id, payeeAddress: payee.address, invoiceRef: e.invoiceRef }),
      lane,
      policyReasons: decision.reasons,
    },
    detail: { lane, allowlisted: payee.allowlisted },
  };
}

/** The columns that record who a payment is to. */
function payeeColumns(payee: Payee): Update {
  return { payee: toJsonSafe(payee), payeeName: payee.ensName, payeeAddress: payee.address };
}

/** States in which a green payment has claimed part of today's auto-approve budget (classified onwards). */
const budgetStates = ["RESOLVED", "REQUEST_SENT", "REQUESTED", "APPROVAL_SENT", "SETTLED"] as const satisfies readonly PaymentState[];

/**
 * Green spend on payments received today (UTC). Dated by `createdAt`: an invoice received just before midnight and
 * classified just after counts toward the earlier day, an edge accepted for a 1,000 USD demo cap.
 */
async function autoApprovedToday(tx: Tx, familyId: string | null): Promise<bigint> {
  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  const [r] = await tx
    .select({ total: sql<string>`coalesce(sum(${payments.amountUsdUnits}), 0)` })
    .from(payments)
    .where(
      and(
        familyId ? eq(payments.familyId, familyId) : isNull(payments.familyId),
        eq(payments.lane, "green"),
        inArray(payments.state, [...budgetStates]),
        gte(payments.createdAt, since),
      ),
    );
  return BigInt(r?.total ?? "0");
}

async function approvalInFlight(tx: Tx, exceptId: string): Promise<boolean> {
  const [r] = await tx
    .select({ n: count() })
    .from(payments)
    .where(and(eq(payments.state, "APPROVAL_SENT"), ne(payments.id, exceptId)));
  return Number(r?.n ?? 0) > 0;
}

/**
 * Advances up to `limit` due payments so work continues even when nobody is polling them. Skips RECEIVED: reading
 * an instruction is a model call of up to ~25s, which the poll of that payment does itself; the sweep only does
 * the short chain steps, so a status poll stays inside the function time limit.
 */
export async function sweep(limit: number, deps: Deps = realDeps): Promise<number> {
  const due = await db()
    .select({ id: payments.id })
    .from(payments)
    .where(and(inArray(payments.state, movingStates.filter((s) => s !== "RECEIVED")), lte(payments.nextAttemptAt, new Date())))
    .orderBy(asc(payments.nextAttemptAt))
    .limit(limit);
  for (const { id } of due) await advance(id, deps);
  return due.length;
}

export async function createPayment(input: { source: "owner" | "public"; rawInput: string; ipHash: string | null; familyId?: string | null }) {
  return db().transaction(async (tx) => {
    const [row] = await tx.insert(payments).values(input).returning();
    if (!row) throw new Error("insert returned no row");
    await tx.insert(paymentEvents).values({ paymentId: row.id, fromState: null, toState: "RECEIVED" });
    return row;
  });
}

export type OwnerApprovalResult = { ok: true; tx: Hash } | { ok: false; status: 400 | 403 | 404 | 409; reason: string };

/**
 * Submits the owner's wallet-signed approval for a held payment. The server checks the signer and that the approval
 * is for this payment's request; the account then verifies the signature again on-chain before paying anything.
 */
export async function approveByOwner(id: string, mt: UnsignedMetaTx, signature: Hex, deps: Deps = realDeps): Promise<OwnerApprovalResult> {
  return db().transaction(async (tx) => {
    const [row] = await tx.select().from(payments).where(eq(payments.id, id)).for("update");
    if (!row) return { ok: false, status: 404, reason: copy.approval.notFound } as const;
    if (row.state !== "AWAITING_OWNER" || row.bloxTxId == null) {
      return { ok: false, status: 409, reason: copy.approval.wrongState(row.state) } as const;
    }
    if (mt.txRecord.txId !== row.bloxTxId) return { ok: false, status: 400, reason: copy.approval.wrongRequest } as const;
    if (!isAddressEqual(mt.txRecord.payment.recipient, row.payeeAddress as Address)) {
      return { ok: false, status: 400, reason: copy.approval.wrongRecipient } as const;
    }
    const family = await familyFor(tx, row.familyId);
    const signer = await recoverTypedDataAddress({ ...approvalTypedData(mt, chain.id, family.account), signature });
    if (!isAddressEqual(signer, family.guardian)) {
      return { ok: false, status: 403, reason: copy.approval.notOwner } as const;
    }
    await lock(tx, "broadcaster");
    if (await approvalInFlight(tx, row.id)) {
      return { ok: false, status: 409, reason: copy.approval.inFlight } as const;
    }
    const hash = await deps.submitApproval({ ...mt, signature }, family);
    await transition(tx, row, "APPROVAL_SENT", { approveTx: hash }, { tx: hash, approver: "owner" });
    return { ok: true, tx: hash } as const;
  });
}
