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
  swapRouter02: getAddress(deployment.swapRouter02),
  familySetup: getAddress(deployment.familySetup),
} as const;

export const ensConfig = {
  parentName: ens.parentName,
  guestParent: ens.guestParent,
  agentName: ens.agentName,
  resolver: getAddress(ens.resolver),
  guestSubregistry: getAddress(ens.guestSubregistry),
  universalResolver: getAddress(ens.universalResolver),
  /** ENSv2 VerifiableFactory and OwnedResolver logic, as the ENS CLI uses them for `resolver deploy`. */
  resolverFactory: getAddress(ens.resolverFactory),
  resolverImplementation: getAddress(ens.resolverImplementation),
  /** Roles a guardian gets on each family member's name (unregister, renew, set subregistry and resolver, admin). */
  memberRoleBitmap: BigInt(ens.memberRoleBitmap),
  /** Member names expire with their parent, team.getbouncer.eth. */
  memberExpiry: BigInt(ens.memberExpiry),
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

/** Self-serve families: what each new family gets and how its setup is sent. */
export const familyConfig = {
  /** BouncerAccount's minimum time-lock; approvals by signature skip it. */
  timelockSeconds: 86_400n,
  /** Settlement may pull at most this much mUSDC, set once during setup (same as the demo family). */
  settlementAllowanceUnits: 10_000_000_000n,
  /** Starting test mUSDC sent to each new family from the broadcaster's float. */
  fundingUnits: 1_000_000_000n,
  /** Inner gas for a configuration step (DeployBouncer.CONFIG_GAS: the role batch needs well over 5M). */
  configGas: 30_000_000n,
  /**
   * Gas for deploying a BouncerAccount. Its constructor registers every role and function schema and used 109.0M gas
   * on a Sepolia fork, near Sepolia's ~200M block limit. Sent with a fixed limit because some RPCs refuse to estimate
   * this much.
   */
  accountDeployGas: 125_000_000n,
  /** Outer gas for submitting a step: the inner budget plus the account's own work. */
  submitGas: 40_000_000n,
  /** How long a guardian has to sign a prepared step. */
  signatureWindowSeconds: 3_600,
  receiptTimeoutMs: 90_000,
  /** EngineBlox.TxStatus.COMPLETED. */
  completedStatus: 5,
  /** Roles the guardian gets on each member's resolver: all of them, as the ENS CLI grants an admin by default. */
  resolverAdminRoles: BigInt("0x" + "1".repeat(64)),
  /** Abuse limits: new families per visitor per day, and in total per day. */
  perVisitorPerDay: 2,
  /** Each new family costs ~110M gas of test ETH, so the daily total stays small. */
  globalPerDay: 10,
  membersPerFamilyPerDay: 10,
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
