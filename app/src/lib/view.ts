import { copy } from "@/content/copy";
import { displayTarget, sentence, short } from "./format";
import { isMoving, type PaymentState } from "./payment-states";

export { isMoving } from "./payment-states";

/**
 * The client-safe shape of a payment and the pure logic that turns it into the three-checkpoint trace
 * (DESIGN.md: AI read → ENS + guest list → chain). Everything here is plain JSON: no bigints, no secrets.
 */
export type PaymentView = {
  id: string;
  /** The family the payment belongs to; null for the demo family. */
  familyId: string | null;
  source: "owner" | "public";
  state: PaymentState;
  lane: "green" | "amber" | null;
  createdAt: string;
  /** The instruction as sent, for public tries only; owner invoices are not exposed. */
  instruction: string | null;
  extracted: {
    payTo: string;
    payToKind: string;
    payeeName: string;
    amount: string;
    currency: string;
    invoiceRef: string;
    rationale: string;
    flags: string[];
  } | null;
  payee: {
    ensName: string | null;
    address: string;
    isGuestName: boolean;
    allowlisted: boolean;
    autoLimitUsd: string | null;
    preferenceNote: string;
  } | null;
  amountUsd: string | null;
  payout: { token: string; amount: string } | null;
  policyReasons: string[];
  requestTx: string | null;
  approveTx: string | null;
  bloxTxId: string | null;
  refusal: { name: string; summary: string } | null;
  /** Set when the payee is paid in a different token than the account holds: converted through Uniswap at settlement. */
  conversion: { from: string; to: string; maxIn: string } | null;
  error: { code: string | null; detail: string | null };
};

export type CheckpointStatus = "pending" | "passed" | "held" | "refused" | "skipped";
export type Checkpoint = { key: "ai" | "ens" | "chain"; title: string; status: CheckpointStatus; headline: string };

export type Outcome = "paid" | "held" | "refused" | "stopped" | "working";

/** Paid with no human approval: the policy's green lane, approved by the auto-approver key within the payee's limit. */
export function paidAutomatically(p: Pick<PaymentView, "state" | "lane">): boolean {
  return p.state === "SETTLED" && p.lane === "green";
}

export function outcomeOf(p: Pick<PaymentView, "state">): Outcome {
  switch (p.state) {
    case "SETTLED":
      return "paid";
    case "AWAITING_OWNER":
      return "held";
    case "REJECTED_ONCHAIN":
    case "FAILED_INNER":
      return "refused";
    case "UNRESOLVABLE_PAYEE":
    case "EXTRACTION_REFUSED":
    case "OVER_PUBLIC_LIMIT":
    case "NEEDS_ATTENTION":
      return "stopped";
    default:
      return "working";
  }
}

export function checkpoints(p: PaymentView): Checkpoint[] {
  const t = copy.checkpoints;
  const ai: Checkpoint = { key: "ai", title: t.titles.ai, status: "pending", headline: t.aiReading };
  const ens: Checkpoint = { key: "ens", title: t.titles.ens, status: "pending", headline: t.ensWaiting };
  const chain: Checkpoint = { key: "chain", title: t.titles.chain, status: "pending", headline: t.chainWaiting };

  if (p.state === "EXTRACTION_REFUSED") {
    ai.status = "refused";
    ai.headline = p.error.detail ? sentence(p.error.detail) : t.aiUnreadable;
    ens.status = chain.status = "skipped";
    ens.headline = chain.headline = t.notReached;
    return [ai, ens, chain];
  }
  if (p.extracted) {
    const e = p.extracted;
    ai.status = "passed";
    ai.headline = t.aiRead(displayTarget(e.payTo), e.amount, e.currency);
    ens.headline = t.ensLooking;
  }

  if (p.state === "UNRESOLVABLE_PAYEE") {
    ens.status = "refused";
    ens.headline = p.error.detail ? sentence(p.error.detail) : t.ensUnresolvable;
    chain.status = "skipped";
    chain.headline = t.notReachedNoPayee;
    return [ai, ens, chain];
  }
  if (p.payee) {
    if (p.payee.allowlisted) {
      ens.status = "passed";
      ens.headline = t.ensGuest(p.payee.ensName ?? short(p.payee.address));
    } else {
      ens.status = "refused";
      ens.headline =
        p.payee.isGuestName && p.payee.ensName
          ? t.ensNamedNotAllowed(p.payee.ensName)
          : p.payee.ensName
            ? t.ensStrangerNamed(p.payee.ensName, short(p.payee.address))
            : t.ensStranger(short(p.payee.address));
    }
  }

  switch (p.state) {
    case "OVER_PUBLIC_LIMIT":
      chain.status = "skipped";
      chain.headline = t.overPublicCap;
      break;
    case "RESOLVED":
    case "REQUEST_SENT":
      chain.headline = t.asking;
      break;
    case "REJECTED_ONCHAIN":
      chain.status = "refused";
      chain.headline = p.refusal?.summary ?? t.refused;
      break;
    case "AWAITING_OWNER":
      chain.status = "held";
      chain.headline = t.held;
      break;
    case "REQUESTED":
    case "APPROVAL_SENT":
      chain.headline = t.settling;
      break;
    case "SETTLED":
      chain.status = "passed";
      chain.headline = t.paid(p.payout?.amount, p.payout?.token);
      break;
    case "FAILED_INNER":
      chain.status = "refused";
      chain.headline = p.refusal?.summary ?? t.innerFailed;
      break;
    case "NEEDS_ATTENTION":
      chain.status = "held";
      chain.headline = p.error.detail ? sentence(p.error.detail) : t.needsAttention;
      break;
  }
  // A payment at rest will not run any more steps: one that never ran was not reached, not in progress.
  if (!isMoving(p.state)) {
    for (const c of [ai, ens, chain]) {
      if (c.status === "pending") {
        c.status = "skipped";
        c.headline = t.notReached;
      }
    }
  }
  return [ai, ens, chain];
}
