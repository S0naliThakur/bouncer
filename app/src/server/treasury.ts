import "server-only";
import { copy } from "@/content/copy";
import {
  BaseError,
  ContractFunctionRevertedError,
  decodeErrorResult,
  decodeEventLog,
  encodeAbiParameters,
  keccak256,
  parseAbiParameters,
  toFunctionSelector,
  toHex,
  TransactionReceiptNotFoundError,
  type Address,
  type TransactionReceipt,
  type Hash,
  type Hex,
  type Log,
} from "viem";
import { bouncerAccountAbi } from "./abi/bouncerAccount";
import { settlementAbi } from "./abi/settlement";
import { gas } from "./config";
import { publicClient, signerAccount, walletClient } from "./chain";
import { demoFamily, type Family } from "./family";

/**
 * The only module that talks to the Bloxchain governed account. Mirrors the flow proven by the Foundry fork tests
 * and the live smoke payment (contracts/script/SmokePayment.s.sol):
 *   1. the agent requests `executeWithPayment(settlement.settle, payment)` → the chain checks the recipient;
 *   2. an approver signs an EIP-712 meta-approval built from the MINED request record;
 *   3. the broadcaster submits it.
 */

export const TxStatus = { PENDING: 1, CANCELLED: 4, COMPLETED: 5, FAILED: 6 } as const;
const SIGN_META_APPROVE = 4;
const SETTLE_OPERATION_TYPE = keccak256(toHex("BOUNCER_SETTLE"));
const SETTLE_SELECTOR = toFunctionSelector("settle(bytes32,address,address,uint256,uint256,bytes32)");
const APPROVE_META_SELECTOR = toFunctionSelector(
  "approveTimeLockExecutionWithMetaTx(((uint256,uint256,uint8,(address,address,uint256,uint256,bytes32,bytes4,bytes),bytes32,bytes32,(address,uint256,address,uint256)),(uint256,uint256,address,bytes4,uint8,uint256,uint256,address),bytes32,bytes,bytes))",
);
export type PaymentRequest = {
  invoiceId: Hex;
  payee: Address;
  tokenIn: Address;
  tokenOut: Address;
  amountOut: bigint;
  maxIn: bigint;
  payeeNode: Hex;
};

export type SentRequest = { hash: Hash; predictedRefusal: DecodedRevert | null };

/**
 * Step 1 (agent key). Simulates against the latest state first, so a refusal's reason is known reliably (free RPCs do
 * not reliably serve calls at past blocks), then sends with a fixed gas limit so a refused request is still mined
 * and visible on the explorer. Returns without waiting; the caller reads the receipt on a later step.
 */
export async function sendRequest(r: PaymentRequest, f: Family = demoFamily()): Promise<SentRequest> {
  const request = requestCall(r, f);
  const check = await checkRequest(request);
  const hash = await walletClient("agent").writeContract({ ...request, gas: check.gas });
  return { hash, predictedRefusal: check.predictedRefusal };
}

type RequestCall = {
  address: Address;
  abi: typeof bouncerAccountAbi;
  functionName: "executeWithPayment";
  args: readonly [Address, bigint, Hex, Hex, bigint, Hex, { recipient: Address; nativeTokenAmount: bigint; erc20TokenAddress: Address; erc20TokenAmount: bigint }];
};

/** Estimates an accepted request's gas, or captures why the chain will refuse it. Sends nothing. */
export async function checkRequest(request: RequestCall): Promise<{ gas: bigint; predictedRefusal: DecodedRevert | null }> {
  try {
    const estimate = await publicClient().estimateContractGas({ ...request, account: signerAccount("agent") });
    return { gas: (estimate * gas.estimateMarginPercent) / 100n, predictedRefusal: null };
  } catch (err) {
    const reason = decodeRevertError(err);
    // Only a decoded contract revert counts as a refusal; RPC trouble must not be mistaken for one.
    if (!reason) throw err;
    return { gas: gas.refusedRequest, predictedRefusal: reason };
  }
}

export function requestCall(r: PaymentRequest, f: Family = demoFamily()): RequestCall {
  const params = encodeAbiParameters(parseAbiParameters("bytes32,address,address,uint256,uint256,bytes32"), [
    r.invoiceId,
    r.tokenIn,
    r.tokenOut,
    r.amountOut,
    r.maxIn,
    r.payeeNode,
  ]);
  return {
    address: f.account,
    abi: bouncerAccountAbi,
    functionName: "executeWithPayment",
    args: [
      f.settlement,
      0n,
      SETTLE_SELECTOR,
      params,
      gas.execution,
      SETTLE_OPERATION_TYPE,
      { recipient: r.payee, nativeTokenAmount: 0n, erc20TokenAddress: r.tokenOut, erc20TokenAmount: r.amountOut },
    ],
  };
}

export type RequestOutcome =
  | { kind: "pending" }
  | { kind: "requested"; txId: bigint }
  | { kind: "refused"; reason: DecodedRevert };

/**
 * Reads the request's receipt. A reverted request is the red lane: the chain refused the payment. The receipt is the
 * proof; the reason comes from the pre-send simulation, or else from a best-effort replay.
 */
export async function readRequestOutcome(
  hash: Hash,
  knownReason?: DecodedRevert | null,
  f: Family = demoFamily(),
): Promise<RequestOutcome> {
  const receipt = await receiptIfMined(hash);
  if (!receipt) return { kind: "pending" };
  if (receipt.status === "reverted") {
    return { kind: "refused", reason: knownReason ?? (await replayRevert(hash, receipt.blockNumber)) };
  }
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== f.account.toLowerCase()) continue;
    try {
      const ev = decodeEventLog({ abi: bouncerAccountAbi, data: log.data, topics: log.topics });
      if (ev.eventName === "TransactionEvent" && ev.args.status === TxStatus.PENDING) return { kind: "requested", txId: ev.args.txId };
    } catch {
      // Not one of ours; keep looking.
    }
  }
  throw new Error(`request ${hash} succeeded but emitted no pending TransactionEvent`);
}

/** Step 2+3 for the green lane: the policy key signs the approval and the broadcaster submits it. */
export async function sendPolicyApproval(txId: bigint, f: Family = demoFamily()): Promise<Hash> {
  const policy = signerAccount("policy");
  const mt = await unsignedApproval(txId, policy.address, f);
  const signature = await policy.sign({ hash: mt.message });
  return submitApproval({ ...mt, signature }, f);
}

/** Builds the unsigned meta-approval from the mined record, for a given signer (policy key or the owner's wallet). */
export async function unsignedApproval(txId: bigint, signer: Address, f: Family = demoFamily()) {
  const client = publicClient();
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
  const mp = await client.readContract({
    address: f.account,
    abi: bouncerAccountAbi,
    functionName: "createMetaTxParams",
    args: [f.account, APPROVE_META_SELECTOR, SIGN_META_APPROVE, deadline, 0n, signer],
  });
  return client.readContract({
    address: f.account,
    abi: bouncerAccountAbi,
    functionName: "generateUnsignedMetaTransactionForExisting",
    args: [txId, mp],
  });
}

type MetaTx = Awaited<ReturnType<typeof unsignedApproval>>;

/** Submits a signed meta-approval from the broadcaster key (it can submit but never sign approvals). */
export async function submitApproval(mt: MetaTx, f: Family = demoFamily()): Promise<Hash> {
  return walletClient("broadcaster").writeContract({
    address: f.account,
    abi: bouncerAccountAbi,
    functionName: "approveTimeLockExecutionWithMetaTx",
    args: [mt],
    gas: gas.approval,
  });
}

export type ApprovalOutcome =
  | { kind: "pending" }
  | { kind: "settled" }
  | { kind: "failed_inner"; reason: DecodedRevert | null }
  /** The approval transaction reverted and the request is still pending on-chain: it can be approved again. */
  | { kind: "reverted"; reason: DecodedRevert }
  /** The request ended in a state this app does not expect (for example cancelled). */
  | { kind: "unexpected"; status: number };

/**
 * A mined approval is not the same as a payment: the inner call can fail inside a successful transaction, and a
 * reverted approval may lose to another approval that already settled the request. The record's status is the
 * truth (PENDING = 1, COMPLETED = 5, FAILED = 6), so it is read in every case.
 */
export async function readApprovalOutcome(hash: Hash, txId: bigint, f: Family = demoFamily()): Promise<ApprovalOutcome> {
  const receipt = await receiptIfMined(hash);
  if (!receipt) return { kind: "pending" };
  const record = await readRecord(txId, f);
  if (record.status === TxStatus.COMPLETED) return { kind: "settled" };
  if (record.status === TxStatus.FAILED) {
    return { kind: "failed_inner", reason: receipt.status === "success" ? innerFailureReason(receipt.logs, txId, record.resultHash, f.account) : null };
  }
  if (record.status === TxStatus.PENDING && receipt.status === "reverted") {
    return { kind: "reverted", reason: await replayRevert(hash, receipt.blockNumber) };
  }
  return { kind: "unexpected", status: record.status };
}

/** The receipt, or null while the transaction is not mined. Any other RPC failure is thrown so the step retries. */
async function receiptIfMined(hash: Hash): Promise<TransactionReceipt | null> {
  try {
    return await publicClient().getTransactionReceipt({ hash });
  } catch (err) {
    if (err instanceof TransactionReceiptNotFoundError) return null;
    throw err;
  }
}

/** Reads a request record. The account only shows records to role holders, so it is read as the agent (FEEDBACK.md). */
async function readRecord(txId: bigint, f: Family) {
  return publicClient().readContract({
    address: f.account,
    abi: bouncerAccountAbi,
    functionName: "getTransaction",
    args: [txId],
    account: signerAccount("agent").address,
  });
}

/** The request record's status (TxStatus). */
export async function requestStatus(txId: bigint, f: Family = demoFamily()): Promise<number> {
  return Number((await readRecord(txId, f)).status);
}

/** The payee allowlist enforced by the chain. Also role-gated, so it is read as the agent. */
export async function payeeAllowlist(f: Family = demoFamily()): Promise<Address[]> {
  const selector = toFunctionSelector("__bloxchain_attached_payment_recipient__()");
  const list = await publicClient().readContract({
    address: f.account,
    abi: bouncerAccountAbi,
    functionName: "getFunctionWhitelistTargets",
    args: [selector],
    account: signerAccount("agent").address,
  });
  return [...list];
}

export type DecodedRevert = { name: string; args: readonly unknown[]; summary: string };

const decodableAbi = [...bouncerAccountAbi, ...settlementAbi];

function describe(name: string, args: readonly unknown[]): string {
  const known = copy.refusals[name as keyof typeof copy.refusals];
  return typeof known === "string" ? known : copy.refusals.other(name, args.length > 0);
}

/**
 * Best-effort reason for a reverted transaction: replay it as eth_call at the block before it, then at the latest
 * block. Historical calls fail intermittently on free RPCs, and the latest state can differ, so callers prefer the
 * reason captured by simulation at send time.
 */
async function replayRevert(hash: Hash, blockNumber: bigint): Promise<DecodedRevert> {
  const client = publicClient();
  const tx = await client.getTransaction({ hash });
  if (!tx.to) return UNKNOWN_REFUSAL;
  for (const at of [blockNumber - 1n, undefined]) {
    try {
      await client.call({ account: tx.from, to: tx.to, data: tx.input, gas: tx.gas, blockNumber: at });
    } catch (err) {
      const decoded = decodeRevertError(err);
      if (decoded) return decoded;
    }
  }
  return UNKNOWN_REFUSAL;
}

const UNKNOWN_REFUSAL: DecodedRevert = { name: "Unknown", args: [], summary: copy.refusals.unknown };

function decodeRevertError(err: unknown): DecodedRevert | null {
  if (!(err instanceof BaseError)) return null;
  const revert: unknown = err.walk((e) => e instanceof ContractFunctionRevertedError || revertDataOf(e) !== null);
  const data = revertDataOf(revert);
  return data ? decodeRevertData(data) : null;
}

/** Raw revert bytes: viem keeps them in `.raw` on ContractFunctionRevertedError and in `.data` on RPC errors. */
function revertDataOf(e: unknown): Hex | null {
  const candidate = e instanceof ContractFunctionRevertedError ? e.raw : (e as { data?: unknown } | null)?.data;
  return typeof candidate === "string" && candidate.startsWith("0x") && candidate.length >= 10 ? (candidate as Hex) : null;
}

function decodeRevertData(data: Hex): DecodedRevert | null {
  try {
    const d = decodeErrorResult({ abi: decodableAbi, data });
    const args = d.args ?? [];
    return { name: d.errorName, args, summary: describe(d.errorName, args) };
  } catch {
    return null;
  }
}

/**
 * On a FAILED inner call, EngineBlox emits the full revert data in `TxExecutionResult` and stores its keccak256 in
 * the record. Decode the event's data only if it matches the stored commitment.
 */
function innerFailureReason(logs: readonly Log[], txId: bigint, resultHash: Hex, account: Address): DecodedRevert | null {
  for (const log of logs) {
    if (log.address.toLowerCase() !== account.toLowerCase()) continue;
    try {
      const ev = decodeEventLog({ abi: bouncerAccountAbi, data: log.data, topics: log.topics });
      if (ev.eventName === "TxExecutionResult" && ev.args.txId === txId && keccak256(ev.args.result) === resultHash) {
        return decodeRevertData(ev.args.result);
      }
    } catch {
      // Not one of ours.
    }
  }
  return null;
}

export { SETTLE_SELECTOR, SETTLE_OPERATION_TYPE };
