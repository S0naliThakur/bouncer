import "server-only";
import { getAddress, type Address } from "viem";
import deployment from "../../../deployments/sepolia.json";
import ens from "../../../deployments/ens-sepolia.json";

/** Every chain address the app uses, read from the files the deploy and setup scripts wrote. */
export const chain = {
  id: deployment.chainId,
  account: getAddress(deployment.bouncerAccount),
  settlement: getAddress(deployment.settlement),
  mUSDC: getAddress(deployment.mUSDC),
  mEURC: getAddress(deployment.mEURC),
  poolFee: deployment.poolFee,
  startBlock: BigInt(deployment.startBlock),
  quoterV2: getAddress(deployment.quoterV2),
} as const;

export const ensConfig = {
  parentName: ens.parentName,
  guestParent: ens.guestParent,
  agentName: ens.agentName,
  resolver: getAddress(ens.resolver),
  guestSubregistry: getAddress(ens.guestSubregistry),
  universalResolver: getAddress(ens.universalResolver),
} as const;

export const tokens: Record<Address, { symbol: string; decimals: number }> = {
  [chain.mUSDC]: { symbol: "mUSDC", decimals: 6 },
  [chain.mEURC]: { symbol: "mEURC", decimals: 6 },
};

/** Business limits. The public per-try cap is shared with the UI, in lib/settings. */
export const limits = {
  dailyAutoCapUsd: "1000",
  slippageBps: 50n,
} as const;

/** Abuse budget for the public try endpoint: fixed windows, counted in Postgres. */
export const rateLimits = {
  perVisitorPerMinute: 5,
  perVisitorPerDay: 30,
  globalPerDay: 1_500,
} as const;

/** Pipeline pacing. */
export const pipeline = {
  /** A step that keeps failing stops here for a human. */
  maxAttempts: 6,
  backoffBaseMs: 2_000,
  backoffMaxMs: 30_000,
  /** How long to wait before checking a sent transaction again. */
  recheckMs: 3_000,
  /** A transaction still unmined after this long was dropped or replaced. */
  stuckAfterMs: 10 * 60_000,
  /** Due payments the status poll also advances, so work continues when nobody polls them. */
  sweepPerPoll: 2,
} as const;

/** Gas. Measured on Sepolia: a refused request 53,635; an accepted request 2,197,064 (it writes a new record). */
export const gas = {
  /** For a request the chain will refuse: enough to be mined and visible on the explorer. */
  refusedRequest: 300_000n,
  /** Margin on an accepted request's estimate, in percent. */
  estimateMarginPercent: 130n,
  approval: 2_500_000n,
  /** Gas the account forwards to Settlement.settle. */
  execution: 1_000_000n,
} as const;

export const timeouts = {
  rpcMs: 15_000,
  /** One model call per pipeline step; keeps the request that runs it inside the 60s function limit. */
  extractionMs: 25_000,
} as const;

export const caches = {
  /** The ENS guest list, used for display and to name raw addresses; payment facts are always re-read. */
  guestListMs: 30_000,
} as const;

/** Health check: warn when a hot key's gas balance drops below this. */
export const minHotKeyBalanceWei = 5_000_000_000_000_000n; // 0.005 ETH
