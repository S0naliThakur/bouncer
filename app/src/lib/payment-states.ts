/**
 * The payment lifecycle, in one place. Client-safe: the database schema, the pipeline, the API and
 * the UI all classify states from these lists, so they cannot drift apart.
 */
export const paymentStates = [
  // Moving: the pipeline still has work to do.
  "RECEIVED",
  "EXTRACTED",
  "RESOLVED",
  "REQUEST_SENT",
  "REQUESTED",
  "APPROVAL_SENT",
  // Resting: waits for the owner's wallet, not for the pipeline.
  "AWAITING_OWNER",
  // Terminal.
  "SETTLED",
  "REJECTED_ONCHAIN",
  "FAILED_INNER",
  "UNRESOLVABLE_PAYEE",
  "EXTRACTION_REFUSED",
  "OVER_PUBLIC_LIMIT",
  "NEEDS_ATTENTION",
] as const;

export type PaymentState = (typeof paymentStates)[number];

export const movingStates = [
  "RECEIVED",
  "EXTRACTED",
  "RESOLVED",
  "REQUEST_SENT",
  "REQUESTED",
  "APPROVAL_SENT",
] as const satisfies readonly PaymentState[];

const moving: ReadonlySet<string> = new Set(movingStates);

/** True while the pipeline can still advance the payment on its own (the UI keeps polling). */
export function isMoving(state: string): boolean {
  return moving.has(state);
}

/** States whose stored refusal is the chain's verdict, not the pre-send prediction. */
const verdictStates: ReadonlySet<string> = new Set<PaymentState>(["REJECTED_ONCHAIN", "FAILED_INNER", "NEEDS_ATTENTION"]);

export function hasChainVerdict(state: string): boolean {
  return verdictStates.has(state);
}
