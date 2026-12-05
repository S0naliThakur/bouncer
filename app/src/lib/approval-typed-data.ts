import type { Address, Hex } from "viem";

/*
 * EIP-712 typed data for a Bloxchain meta-approval, matching EngineBlox.generateMessageHash (engine 1.1.0):
 * domain ("Bloxchain", "1.1.0", chainId, the account) and primary type MetaTransaction. A wallet signing this
 * produces the raw EIP-712 signature the account recovers. Client-safe: no secrets, no I/O.
 */

/** The full EngineBlox.MetaTransaction as the account returns it (only some fields are signed). */
export type UnsignedMetaTx = {
  txRecord: {
    txId: bigint;
    releaseTime: bigint;
    status: number;
    message: Hex;
    resultHash: Hex;
    params: {
      requester: Address;
      target: Address;
      value: bigint;
      gasLimit: bigint;
      operationType: Hex;
      executionSelector: Hex;
      executionParams: Hex;
    };
    payment: { recipient: Address; nativeTokenAmount: bigint; erc20TokenAddress: Address; erc20TokenAmount: bigint };
  };
  params: {
    chainId: bigint;
    nonce: bigint;
    handlerContract: Address;
    handlerSelector: Hex;
    action: number;
    deadline: bigint;
    maxGasPrice: bigint;
    signer: Address;
  };
  message: Hex;
  signature: Hex;
  data: Hex;
};

/** Rebuilds bigints in a meta-transaction that travelled as JSON (bigints as decimal strings). */
export function reviveMetaTx(json: unknown): UnsignedMetaTx {
  const j = json as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const r = j.txRecord, p = r.params, pay = r.payment, mp = j.params;
  return {
    txRecord: {
      txId: BigInt(r.txId),
      releaseTime: BigInt(r.releaseTime),
      status: Number(r.status),
      message: r.message,
      resultHash: r.resultHash,
      params: {
        requester: p.requester,
        target: p.target,
        value: BigInt(p.value),
        gasLimit: BigInt(p.gasLimit),
        operationType: p.operationType,
        executionSelector: p.executionSelector,
        executionParams: p.executionParams,
      },
      payment: {
        recipient: pay.recipient,
        nativeTokenAmount: BigInt(pay.nativeTokenAmount),
        erc20TokenAddress: pay.erc20TokenAddress,
        erc20TokenAmount: BigInt(pay.erc20TokenAmount),
      },
    },
    params: {
      chainId: BigInt(mp.chainId),
      nonce: BigInt(mp.nonce),
      handlerContract: mp.handlerContract,
      handlerSelector: mp.handlerSelector,
      action: Number(mp.action),
      deadline: BigInt(mp.deadline),
      maxGasPrice: BigInt(mp.maxGasPrice),
      signer: mp.signer,
    },
    message: j.message,
    signature: j.signature ?? "0x",
    data: j.data,
  };
}

const approvalTypes = {
  MetaTransaction: [
    { name: "txRecord", type: "MetaTxRecord" },
    { name: "params", type: "MetaTxParams" },
    { name: "data", type: "bytes" },
  ],
  MetaTxRecord: [
    { name: "txId", type: "uint256" },
    { name: "params", type: "TxParams" },
    { name: "payment", type: "PaymentDetails" },
  ],
  TxParams: [
    { name: "requester", type: "address" },
    { name: "target", type: "address" },
    { name: "value", type: "uint256" },
    { name: "gasLimit", type: "uint256" },
    { name: "operationType", type: "bytes32" },
    { name: "executionSelector", type: "bytes4" },
    { name: "executionParams", type: "bytes" },
  ],
  MetaTxParams: [
    { name: "chainId", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "handlerContract", type: "address" },
    { name: "handlerSelector", type: "bytes4" },
    { name: "action", type: "uint8" },
    { name: "deadline", type: "uint256" },
    { name: "maxGasPrice", type: "uint256" },
    { name: "signer", type: "address" },
  ],
  PaymentDetails: [
    { name: "recipient", type: "address" },
    { name: "nativeTokenAmount", type: "uint256" },
    { name: "erc20TokenAddress", type: "address" },
    { name: "erc20TokenAmount", type: "uint256" },
  ],
} as const;

export function approvalTypedData(mt: UnsignedMetaTx, chainId: number, account: Address) {
  const r = mt.txRecord;
  return {
    domain: { name: "Bloxchain", version: "1.1.0", chainId, verifyingContract: account },
    types: approvalTypes,
    primaryType: "MetaTransaction" as const,
    message: {
      txRecord: { txId: r.txId, params: r.params, payment: r.payment },
      params: mt.params,
      data: mt.data,
    },
  };
}
