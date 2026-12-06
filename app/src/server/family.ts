import "server-only";
import { getAddress, type Address } from "viem";
import { chain } from "./config";
import { env } from "./env";

/**
 * Whose money a payment moves: the family's governed account, its Settlement, and the guardian who owns both and
 * whose names are the family's guest list. `id` is null for the demo family, whose contracts come from deployments/.
 */
export type Family = { id: string | null; account: Address; settlement: Address; guardian: Address };

export function demoFamily(): Family {
  return { id: null, account: chain.account, settlement: chain.settlement, guardian: getAddress(env().OWNER_ADDRESS) };
}
