"use client";

import type { Address } from "viem";
import { sepolia } from "wagmi/chains";
import { approvalTypedData, reviveMetaTx } from "@/lib/approval-typed-data";

/** A step the server prepared for the guardian's wallet: an unsigned Bloxchain meta-transaction (bigints as strings). */
export type PreparedStep = { index: number; kind: number; metaTx: unknown };

/**
 * The EIP-712 data the wallet shows and signs for a prepared step. The verifying contract is the family's account,
 * so a signature for one account is useless on any other.
 */
export function stepTypedData(step: PreparedStep, account: Address) {
  return approvalTypedData(reviveMetaTx(step.metaTx), sepolia.id, account);
}
