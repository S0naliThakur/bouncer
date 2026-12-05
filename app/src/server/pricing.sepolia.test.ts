import { describe, expect, it } from "vitest";
import { quotePayout } from "./pricing";

const live = Boolean(process.env.SEPOLIA_RPC_URL && process.env.AGENT_PRIVATE_KEY);
const USDC = "0x80Ec369Cae8D7f26ef1A9b2A3903E179bE0EAaaf";
const EURC = "0x1d46dEff7c136626b006E4A35CA6f0cF7E11A698";

describe.skipIf(!live)("pricing against the Sepolia pool", { timeout: 30_000 }, () => {
  it("pays mUSDC payees the invoice amount with no swap", async () => {
    const q = await quotePayout(100_000_000n, USDC);
    expect(q).toMatchObject({ tokenIn: USDC, tokenOut: USDC, amountOut: 100_000_000n, maxIn: 100_000_000n });
  });

  it("converts 100 USD into about 92.5 mEURC at the pool's ~1.08 price, spending at most 100 USD + 0.5%", async () => {
    const q = await quotePayout(100_000_000n, EURC);
    expect(q.tokenOut).toBe(EURC);
    expect(Number(q.amountOut) / 1e6).toBeGreaterThan(92);
    expect(Number(q.amountOut) / 1e6).toBeLessThan(93);
    // Rounding down the output means the exact-output cost never exceeds the invoice.
    expect(q.expectedIn).toBeLessThanOrEqual(100_000_000n);
    expect(q.maxIn).toBe((q.expectedIn * 10_050n) / 10_000n);
    // Settlement's on-chain bound is 1.1016 mUSDC per mEURC; the request must stay inside it.
    expect(q.maxIn).toBeLessThanOrEqual((q.amountOut * 11_016n) / 10_000n);
  });
});
