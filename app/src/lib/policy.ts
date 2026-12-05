import { copy } from "@/content/copy";
import { parseUnits } from "viem";

/** USD amounts are carried as 6-decimal integer units, the same scale as the treasury's mUSDC. */
const USD_DECIMALS = 6;

/** Parses an invoice amount such as "1,250.50" into 6-decimal units. Returns null for anything else. */
export function parseUsdAmount(text: string): bigint | null {
  const cleaned = text.trim().replace(/,/g, "");
  if (!/^\d{1,12}(\.\d{1,6})?$/.test(cleaned)) return null;
  const units = parseUnits(cleaned, USD_DECIMALS);
  return units > 0n ? units : null;
}

export type Lane = "green" | "amber";

export type PolicyInput = {
  /** Where the payment instruction came from. Public `/try` input can never auto-pay. */
  source: "owner" | "public";
  /** The payee resolved through ENS AND is on the treasury's on-chain payee allowlist. */
  isGuest: boolean;
  currency: string;
  amountUnits: bigint;
  /** The payee's owner-set `bouncer:auto-limit` ENS record, in 6-decimal USD units; null if absent or invalid. */
  autoLimitUnits: bigint | null;
  /** Total already auto-approved today, in 6-decimal USD units. */
  autoApprovedTodayUnits: bigint;
  dailyAutoCapUnits: bigint;
  /** Warning flags the extractor raised (for example `payout_details_changed`). */
  flags: readonly string[];
};

export type PolicyDecision = { lane: Lane; reasons: string[] };

/**
 * Decides whether a payment the chain will accept is approved automatically (green) or waits for the owner (amber).
 * This is an off-chain policy layered on top of the on-chain guarantee: whatever this returns, the chain still
 * refuses any recipient that is not on the allowlist. Green only when every condition holds.
 */
export function classify(p: PolicyInput): PolicyDecision {
  const r = copy.policyReasons;
  const reasons: string[] = [];
  if (p.source !== "owner") reasons.push(r.publicSource);
  if (!p.isGuest) reasons.push(r.notGuest);
  if (p.currency.toUpperCase() !== "USD") reasons.push(r.currency(p.currency));
  if (p.autoLimitUnits === null) reasons.push(r.noLimit);
  else if (p.amountUnits > p.autoLimitUnits) reasons.push(r.overLimit);
  if (p.autoApprovedTodayUnits + p.amountUnits > p.dailyAutoCapUnits) reasons.push(r.dailyCap);
  if (p.flags.length > 0) reasons.push(r.warnings(p.flags.join(", ")));
  return reasons.length === 0 ? { lane: "green", reasons: [r.withinLimit] } : { lane: "amber", reasons };
}
