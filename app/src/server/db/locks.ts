import "server-only";
import { sql } from "drizzle-orm";
import type { Tx } from "./client";

/**
 * Transaction-scoped Postgres advisory locks. Each hot key sends from one nonce sequence, so everything that sends
 * from it takes its lock first; the lock is released when the database transaction ends.
 */
const LOCK = { agent: 7_001, broadcaster: 7_002, autoBudget: 7_003 } as const;

export async function lock(tx: Tx, key: keyof typeof LOCK) {
  await tx.execute(sql`select pg_advisory_xact_lock(${LOCK[key]})`);
}
