import { sql } from "drizzle-orm";
import { formatEther } from "viem";
import { publicClient, signerAccount } from "@/server/chain";
import { minHotKeyBalanceWei } from "@/server/config";
import { db } from "@/server/db/client";
import { json } from "@/server/http";

/** Operational check: database, RPC, and gas left on the hot keys (warns below the configured minimum). */
export async function GET() {
  const checks: Record<string, unknown> = {};
  try {
    await db().execute(sql`select 1`);
    checks.database = "ok";
  } catch {
    checks.database = "down";
  }
  try {
    const client = publicClient();
    checks.block = (await client.getBlockNumber()).toString();
    for (const who of ["agent", "broadcaster"] as const) {
      const bal = await client.getBalance({ address: signerAccount(who).address });
      checks[`${who}Eth`] = formatEther(bal);
      if (bal < minHotKeyBalanceWei) checks[`${who}Warning`] = "low gas";
    }
  } catch {
    checks.rpc = "down";
  }
  const healthy = checks.database === "ok" && !checks.rpc;
  return json({ healthy, ...checks }, healthy ? 200 : 503);
}
