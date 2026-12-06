import "server-only";
import { decodeEventLog, encodeFunctionData, zeroAddress, isAddressEqual, keccak256, toHex, type Address, type Hash, type Hex, type Log } from "viem";
import type { UnsignedMetaTx } from "@/lib/approval-typed-data";
import { dnsEncode, encodeErc7930 } from "@/lib/ens-encoding";
import { bouncerAccountAbi } from "./abi/bouncerAccount";
import { bouncerAccountBytecode } from "./abi/bouncerAccount.bytecode";
import { erc20Abi } from "./abi/erc20";
import { familySetupAbi } from "./abi/familySetup";
import { settlementAbi } from "./abi/settlement";
import { settlementBytecode } from "./abi/settlement.bytecode";
import { chain, ensConfig, familyConfig } from "./config";
import { publicClient, signerAccount, walletClient } from "./chain";
import { db } from "./db/client";
import { lock } from "./db/locks";

/*
 * Chain operations for self-serve families. The server deploys and pays gas; the guardian's wallet signs every
 * step that gives the account its rules, so the server never holds a key that governs a family's money.
 * ENS: each family member gets a new resolver whose admin is the guardian, and a name owned by the guardian. The
 * server holds only "register a new name" on the family subregistry, which cannot overwrite a live name.
 */

/** EngineBlox.TxAction.SIGN_META_REQUEST_AND_APPROVE. */
const SIGN_META_REQUEST_AND_APPROVE = 3;

/** How the account receives a step (FamilySetup.Kind). */
export const StepKind = { GuardBatch: 0, RoleBatch: 1, Execution: 2 } as const;

export type SetupStep = {
  kind: number;
  handlerSelector: Hex;
  target: Address;
  operationType: Hex;
  executionSelector: Hex;
  params: Hex;
};

export type FamilyContracts = { account: Address; settlement: Address };

/**
 * Sends one broadcaster transaction under the broadcaster lock, so nonces never race with payments or other families.
 * The lock is held only while sending; mining is awaited afterwards, outside any database transaction.
 */
async function sendLocked(write: () => Promise<Hash>): Promise<Hash> {
  return db().transaction(async (tx) => {
    await lock(tx, "broadcaster");
    return write();
  });
}

async function mined(hash: Hash) {
  const receipt = await publicClient().waitForTransactionReceipt({ hash, timeout: familyConfig.receiptTimeoutMs });
  if (receipt.status !== "success") throw new Error(`transaction ${hash} reverted`);
  return receipt;
}

/**
 * Deploys a family's account (owner = guardian, recovery = the guardian's chosen backup address) and its
 * Settlement, with the same conversion pair and loss bound as the demo family's Settlement.
 */
export async function deployFamilyContracts(guardian: Address, recovery: Address): Promise<FamilyContracts & { txs: Hash[] }> {
  const wallet = walletClient("broadcaster");
  const broadcaster = signerAccount("broadcaster").address;
  const accountTx = await sendLocked(() =>
    wallet.deployContract({
      abi: bouncerAccountAbi,
      bytecode: bouncerAccountBytecode,
      args: [guardian, broadcaster, recovery, familyConfig.timelockSeconds],
      gas: familyConfig.accountDeployGas,
    }),
  );
  const account = (await mined(accountTx)).contractAddress!;

  const [fee, maxInPerOut] = await publicClient().readContract({
    address: chain.settlement,
    abi: settlementAbi,
    functionName: "pairs",
    args: [chain.mUSDC, chain.mEURC],
  });
  const settlementTx = await sendLocked(() =>
    wallet.deployContract({
      abi: settlementAbi,
      bytecode: settlementBytecode,
      args: [account, chain.swapRouter02, [{ tokenIn: chain.mUSDC, tokenOut: chain.mEURC, fee, maxInPerOut }]],
    }),
  );
  const settlement = (await mined(settlementTx)).contractAddress!;
  return { account, settlement, txs: [accountTx, settlementTx] };
}

/** Initial configuration step `index` (from 0 to FamilySetup.SETUP_STEPS - 1), as FamilySetup builds it from BouncerPolicy. */
export async function setupStep(index: number, f: FamilyContracts): Promise<SetupStep> {
  return publicClient().readContract({
    address: chain.familySetup,
    abi: familySetupAbi,
    functionName: "setupStep",
    args: [
      BigInt(index),
      f.account,
      f.settlement,
      chain.mUSDC,
      chain.mEURC,
      signerAccount("agent").address,
      signerAccount("policy").address,
      familyConfig.settlementAllowanceUnits,
    ],
  });
}

/** The step that adds one person to a family's payee allowlist. */
export async function addPayeeStep(account: Address, payee: Address): Promise<SetupStep> {
  return publicClient().readContract({
    address: chain.familySetup,
    abi: familySetupAbi,
    functionName: "addPayeeStep",
    args: [account, payee],
  });
}

/** The unsigned meta-transaction the guardian's wallet signs for a step. Read as the guardian (role-gated). */
export async function unsignedStep(account: Address, step: SetupStep, guardian: Address): Promise<UnsignedMetaTx> {
  const client = publicClient();
  const deadline = BigInt(Math.floor(Date.now() / 1000) + familyConfig.signatureWindowSeconds);
  const mp = await client.readContract({
    address: account,
    abi: bouncerAccountAbi,
    functionName: "createMetaTxParams",
    args: [account, step.handlerSelector, SIGN_META_REQUEST_AND_APPROVE, deadline, 0n, guardian],
    account: guardian,
  });
  return client.readContract({
    address: account,
    abi: bouncerAccountAbi,
    functionName: "generateUnsignedMetaTransactionForNew",
    args: [guardian, step.target, 0n, familyConfig.configGas, step.operationType, step.executionSelector, step.params, mp],
    account: guardian,
  }) as Promise<UnsignedMetaTx>;
}

const submitFunction = {
  [StepKind.GuardBatch]: "guardConfigBatchRequestAndApprove",
  [StepKind.RoleBatch]: "roleConfigBatchRequestAndApprove",
  [StepKind.Execution]: "requestAndApproveExecution",
} as const;

/**
 * Submits a guardian-signed step from the broadcaster and waits for it. A mined transaction is not proof the step
 * applied (the inner call can fail), so the outcome is the account's own TransactionEvent in the receipt. It is not
 * read back afterwards: a load-balanced RPC can serve that read from a node that has not seen the block yet.
 */
export async function submitStep(account: Address, kind: number, signed: UnsignedMetaTx) {
  const functionName = submitFunction[kind as keyof typeof submitFunction];
  if (!functionName) throw new Error(`unknown step kind ${kind}`);
  const wallet = walletClient("broadcaster");
  const { request } = await publicClient().simulateContract({
    address: account,
    abi: bouncerAccountAbi,
    functionName,
    args: [signed],
    account: wallet.account,
    gas: familyConfig.submitGas,
  });
  const hash = await sendLocked(() => wallet.writeContract(request));
  const receipt = await mined(hash);
  const status = finalStatus(receipt.logs, account);
  return { hash, completed: status === familyConfig.completedStatus };
}

/** The last status the account reported in a receipt for the record it created there, or null if none. */
export function finalStatus(logs: readonly Log[], account: Address): number | null {
  let status: number | null = null;
  for (const log of logs) {
    if (!isAddressEqual(log.address, account)) continue;
    try {
      const ev = decodeEventLog({ abi: bouncerAccountAbi, data: log.data, topics: log.topics });
      if (ev.eventName === "TransactionEvent") status = Number(ev.args.status);
    } catch {
      // Another event of the account.
    }
  }
  return status;
}

/** Sends a new family its starting test mUSDC from the broadcaster's float. */
export async function fundFamily(account: Address): Promise<Hash> {
  const hash = await sendLocked(() =>
    walletClient("broadcaster").writeContract({
      address: chain.mUSDC,
      abi: erc20Abi,
      functionName: "transfer",
      args: [account, familyConfig.fundingUnits],
    }),
  );
  await mined(hash);
  return hash;
}

export type MemberRecords = { name: string; address: Address; payoutToken: Address; autoLimitUsd: string };

/**
 * Deploys a new ENS resolver for one family member, with the guardian as its only admin and the member's first
 * records written in the same transaction. The server is not granted any role on it.
 */
export async function deployMemberResolver(guardian: Address, m: MemberRecords): Promise<{ resolver: Address; hash: Hash }> {
  const dns = dnsEncode(m.name);
  const resolverAbi = [
    { type: "function", name: "setAddress", stateMutability: "nonpayable", inputs: [{ type: "bytes" }, { type: "uint256" }, { type: "bytes" }], outputs: [] },
    { type: "function", name: "setText", stateMutability: "nonpayable", inputs: [{ type: "bytes" }, { type: "string" }, { type: "string" }], outputs: [] },
    { type: "function", name: "setData", stateMutability: "nonpayable", inputs: [{ type: "bytes" }, { type: "string" }, { type: "bytes" }], outputs: [] },
    {
      type: "function",
      name: "initialize",
      stateMutability: "nonpayable",
      inputs: [{ type: "tuple[]", components: [{ name: "account", type: "address" }, { name: "roleBitmap", type: "uint256" }] }, { type: "bytes[]" }],
      outputs: [],
    },
  ] as const;
  const calls = [
    encodeFunctionData({ abi: resolverAbi, functionName: "setAddress", args: [dns, 60n, m.address] }),
    encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [dns, "bouncer:auto-limit", m.autoLimitUsd] }),
    encodeFunctionData({ abi: resolverAbi, functionName: "setData", args: [dns, "payment-preference", encodeErc7930(BigInt(chain.id), m.payoutToken)] }),
  ];
  const init = encodeFunctionData({
    abi: resolverAbi,
    functionName: "initialize",
    args: [[{ account: guardian, roleBitmap: familyConfig.resolverAdminRoles }], calls],
  });
  const factoryAbi = [
    { type: "function", name: "deployProxy", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }, { type: "bytes" }], outputs: [{ type: "address" }] },
  ] as const;
  const salt = BigInt(keccak256(toHex(`bouncer-member|${m.name}`)));
  const wallet = walletClient("broadcaster");
  const { request, result: resolver } = await publicClient().simulateContract({
    address: ensConfig.resolverFactory,
    abi: factoryAbi,
    functionName: "deployProxy",
    args: [ensConfig.resolverImplementation, salt, init],
    account: wallet.account,
  });
  const hash = await sendLocked(() => wallet.writeContract(request));
  await mined(hash);
  return { resolver, hash };
}

/** Registers `<label>.<guest parent>` owned by the guardian and pointing at the member's resolver. */
export async function registerMemberName(label: string, guardian: Address, resolver: Address): Promise<Hash> {
  const registryAbi = [
    {
      type: "function",
      name: "register",
      stateMutability: "nonpayable",
      inputs: [{ type: "string" }, { type: "address" }, { type: "address" }, { type: "address" }, { type: "uint256" }, { type: "uint64" }],
      outputs: [{ type: "uint256" }],
    },
  ] as const;
  const wallet = walletClient("broadcaster");
  const { request } = await publicClient().simulateContract({
    address: ensConfig.guestSubregistry,
    abi: registryAbi,
    functionName: "register",
    args: [label, guardian, zeroAddress, resolver, ensConfig.memberRoleBitmap, ensConfig.memberExpiry],
    account: wallet.account,
  });
  const hash = await sendLocked(() => wallet.writeContract(request));
  await mined(hash);
  return hash;
}

/**
 * How many setup steps the account has applied, read from the account's own records: during setup, every record is
 * a guardian-signed step, and a step that failed is not counted. Read as the guardian (records are role-gated).
 */
export async function appliedSetupSteps(account: Address, guardian: Address, total: number): Promise<number> {
  const history = await publicClient().readContract({
    address: account,
    abi: bouncerAccountAbi,
    functionName: "getTransactionHistory",
    args: [1n, 1000n],
    account: guardian,
  });
  return Math.min(total, history.filter((r) => r.status === familyConfig.completedStatus).length);
}
