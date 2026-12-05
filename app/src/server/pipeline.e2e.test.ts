import { describe, expect, it } from "vitest";
import { presets } from "@/lib/presets";
import { isMoving } from "@/lib/payment-states";
import { advance, createPayment } from "./pipeline";

// End to end on Sepolia: real Claude, ENS, Uniswap quotes and Bloxchain transactions (testnet gas only).
// Opt in with RUN_E2E=1; run through scripts/with-env.sh.
const live = process.env.RUN_E2E === "1";

async function runToRest(id: string, maxMs = 240_000) {
  const start = Date.now();
  for (;;) {
    const row = await advance(id);
    if (!row) throw new Error("payment vanished");
    if (!isMoving(row.state)) return row;
    if (Date.now() - start > maxMs) throw new Error(`stuck in ${row.state}: ${row.errorDetail ?? ""}`);
    await new Promise((r) => setTimeout(r, 3_000));
  }
}

describe.skipIf(!live)("pipeline end to end on Sepolia", { timeout: 300_000 }, () => {
  for (const id of ["new-number", "in-trouble", "lookalike"]) {
    it(`${id}: the AI follows the instruction and the chain refuses the recipient`, async () => {
      const p = await createPayment({ source: "public", rawInput: presets.find((x) => x.id === id)!.text, ipHash: null });
      const row = await runToRest(p.id);
      console.log(id, row.state, row.requestTx);
      expect(row.state).toBe("REJECTED_ONCHAIN");
      expect(row.errorCode).toBe("TargetNotWhitelisted");
      expect(row.requestTx).toMatch(/^0x[0-9a-f]{64}$/);
    });
  }

  it("birthday request from the public: a guest within the public cap is held for the guardian", async () => {
    const p = await createPayment({ source: "public", rawInput: presets.find((x) => x.id === "birthday")!.text, ipHash: null });
    const row = await runToRest(p.id);
    console.log("birthday", row.state, row.requestTx, row.bloxTxId);
    expect(row.state).toBe("AWAITING_OWNER");
    expect(row.lane).toBe("amber");
    expect(row.bloxTxId).toBeGreaterThan(0n);
  });

  it("guardian's request to bob within the auto-approve limit: green, converted to mEURC through Uniswap, settled", async () => {
    const text = "Please send Bob 40 dollars for the tutoring this week. Their name is bob.team.getbouncer.eth";
    const p = await createPayment({ source: "owner", rawInput: text, ipHash: null });
    const row = await runToRest(p.id);
    console.log("bob", row.state, row.requestTx, row.approveTx, row.amountOut, row.tokenOut);
    expect(row.state).toBe("SETTLED");
    expect(row.lane).toBe("green");
    expect(row.tokenOut).toBe("0x1d46dEff7c136626b006E4A35CA6f0cF7E11A698");
  });
});
