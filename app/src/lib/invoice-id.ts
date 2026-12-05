import { keccak256, toHex, type Hex } from "viem";

/**
 * The on-chain double-payment key (Settlement refuses a repeated id).
 *   Owner invoices: one payment per resolved payee address + invoice reference, so naming the same payee by ENS name
 *   in one email and by raw address in the next cannot pay the invoice twice.
 *   Public tries, or invoices without a reference: one per payment row, so a public visitor can never burn a real
 *   invoice's id.
 */
export function invoiceIdFor(p: { source: "owner" | "public"; paymentId: string; payeeAddress: string; invoiceRef: string }): Hex {
  const ref = p.invoiceRef.trim().toUpperCase();
  if (p.source === "owner" && ref) return keccak256(toHex(`invoice|${p.payeeAddress.toLowerCase()}|${ref}`));
  return keccak256(toHex(`try|${p.paymentId}`));
}
