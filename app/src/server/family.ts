import "server-only";
import { getAddress, type Address } from "viem";
import { chain } from "./config";
import type { families } from "./db/schema";
import { env } from "./env";

/**
 * Whose money a payment moves: the family's governed account, its Settlement, and the guardian who owns both and
 * whose names are the family's guest list. `id` is null for the demo family, whose contracts come from deployments/.
 */
export type Family = { id: string | null; account: Address; settlement: Address; guardian: Address };

export type FamilyRow = typeof families.$inferSelect;

/** A self-serve family: its own row, so it always has an id. */
export type OwnFamily = Family & { id: string };

/** Whose account a page shows, and so what the visitor may do there (only `own` may add people). */
export type Viewing = { kind: "visitor"; family: Family } | { kind: "demoGuardian"; family: Family } | { kind: "own"; family: OwnFamily };

/**
 * A visitor (signed out, or setup unfinished) sees the demo family; the demo family's owner sees it as its guardian;
 * any other guardian sees, and manages, their own family.
 */
export function viewingOf(mine: Family | null, demo: Family): Viewing {
  if (!mine) return { kind: "visitor", family: demo };
  if (mine.id === null) return { kind: "demoGuardian", family: mine };
  return { kind: "own", family: { ...mine, id: mine.id } };
}

/** Where a self-serve family's setup stands. */
export type FamilyStage = "none" | "configuring" | "ready";

export function demoFamily(): Family {
  return { id: null, account: chain.account, settlement: chain.settlement, guardian: getAddress(env().OWNER_ADDRESS) };
}

/**
 * The one readiness rule. No account yet: deployment never finished, so the guardian starts again. Ready once the
 * starting funds were sent, which happens only after every setup step is confirmed on-chain.
 */
export function stageOf(row: FamilyRow | null): FamilyStage {
  if (!row?.account || !row.settlement) return "none";
  return row.fundTx ? "ready" : "configuring";
}

/** The family a stored row stands for, or null until it is ready to pay anyone. */
export function toFamily(row: FamilyRow | null): Family | null {
  if (!row || stageOf(row) !== "ready") return null;
  return { id: row.id, account: getAddress(row.account!), settlement: getAddress(row.settlement!), guardian: getAddress(row.guardian) };
}
