import "server-only";
import type { Address } from "viem";
import { quoterV2Abi } from "./abi/external";
import { chain, limits } from "./config";
import { publicClient } from "./chain";

export type Quote = {
  tokenIn: Address;
  tokenOut: Address;
  /** Exactly what the payee receives (the attached payment amount). */
  amountOut: bigint;
  /** The most the treasury may spend converting; Settlement also enforces its own on-chain bound. */
  maxIn: bigint;
  /** The quote's expected input, for display. */
  expectedIn: bigint;
};

/**
 * Converts a USD invoice (6-decimal mUSDC units) into what the payee is paid:
 *   same token → pay the amount as is;
 *   mEURC → quote how much mEURC the USD buys, round down, then quote the exact-output cost and add slippage.
 * Quotes are simulated calls (QuoterV2 is not a view function); they never send a transaction.
 */
export async function quotePayout(usdUnits: bigint, payoutToken: Address): Promise<Quote> {
  if (payoutToken === chain.mUSDC) {
    return { tokenIn: chain.mUSDC, tokenOut: chain.mUSDC, amountOut: usdUnits, maxIn: usdUnits, expectedIn: usdUnits };
  }
  const client = publicClient();
  const { result: exactIn } = await client.simulateContract({
    address: chain.quoterV2,
    abi: quoterV2Abi,
    functionName: "quoteExactInputSingle",
    args: [{ tokenIn: chain.mUSDC, tokenOut: payoutToken, amountIn: usdUnits, fee: chain.poolFee, sqrtPriceLimitX96: 0n }],
  });
  const amountOut = exactIn[0];
  const { result: exactOut } = await client.simulateContract({
    address: chain.quoterV2,
    abi: quoterV2Abi,
    functionName: "quoteExactOutputSingle",
    args: [{ tokenIn: chain.mUSDC, tokenOut: payoutToken, amount: amountOut, fee: chain.poolFee, sqrtPriceLimitX96: 0n }],
  });
  const expectedIn = exactOut[0];
  const maxIn = (expectedIn * (10_000n + limits.slippageBps)) / 10_000n;
  return { tokenIn: chain.mUSDC, tokenOut: payoutToken, amountOut, maxIn, expectedIn };
}
