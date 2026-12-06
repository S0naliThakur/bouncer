import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { privateKeyToAccount } from "viem/accounts";
import { copy } from "@/content/copy";
import { approvalTypedData, reviveMetaTx } from "@/lib/approval-typed-data";
import { toJsonSafe } from "@/lib/json";
import { chain } from "./config";
import { publicClient } from "./chain";
import { db } from "./db/client";
import { payments } from "./db/schema";
import { advance, approveByOwner } from "./pipeline";
import { unsignedApproval } from "./treasury";
import { demoFamily } from "./family";

// Approves the held public payment with the OWNER key, through the same path the Approve button uses.
// Opt in with RUN_OWNER_APPROVAL=1 (it spends testnet gas and settles a real testnet payment).
const live = process.env.RUN_OWNER_APPROVAL === "1";
const erc20 = [{ type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] }] as const;

describe.skipIf(!live)("owner approval on Sepolia", { timeout: 300_000 }, () => {
  it("rejects a non-owner signature, then settles with the owner's", async () => {
    const [row] = await db().select().from(payments).where(eq(payments.state, "AWAITING_OWNER"));
    expect(row, "a payment awaiting the owner").toBeDefined();
    const owner = privateKeyToAccount(process.env.OWNER_PRIVATE_KEY as `0x${string}`);
    const policy = privateKeyToAccount(process.env.POLICY_PRIVATE_KEY as `0x${string}`);

    // What the browser receives over HTTP, and sends back.
    const mt = reviveMetaTx(toJsonSafe(await unsignedApproval(row!.bloxTxId!, owner.address, demoFamily())));
    const typed = approvalTypedData(mt, chain.id, chain.account);

    const wrong = await approveByOwner(row!.id, mt, await policy.signTypedData(typed));
    expect(wrong).toEqual({ ok: false, status: 403, reason: copy.approval.notOwner });

    const before = await publicClient().readContract({ address: row!.tokenOut as `0x${string}`, abi: erc20, functionName: "balanceOf", args: [row!.payeeAddress as `0x${string}`] });
    const res = await approveByOwner(row!.id, mt, await owner.signTypedData(typed));
    expect(res.ok).toBe(true);
    console.log("owner approval tx", res.ok && res.tx);

    let state = "APPROVAL_SENT";
    for (let i = 0; i < 40 && state === "APPROVAL_SENT"; i++) {
      await new Promise((r) => setTimeout(r, 3_000));
      state = (await advance(row!.id))!.state;
    }
    expect(state).toBe("SETTLED");
    const after = await publicClient().readContract({ address: row!.tokenOut as `0x${string}`, abi: erc20, functionName: "balanceOf", args: [row!.payeeAddress as `0x${string}`] });
    expect(after - before).toBe(row!.amountOut);
    console.log("payee received", (after - before).toString());
  });
});
