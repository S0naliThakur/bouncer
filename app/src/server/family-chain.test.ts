import { describe, expect, it } from "vitest";
import { encodeAbiParameters, encodeEventTopics, type Address, type Hex, type Log } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { bouncerAccountAbi } from "./abi/bouncerAccount";
import { familyConfig } from "./config";
import { finalStatus } from "./family-chain";

const randomAddress = () => privateKeyToAccount(generatePrivateKey()).address;
const zero32 = `0x${"00".repeat(32)}` as Hex;
const PENDING = 1;
const FAILED = 6;

/** A TransactionEvent log as the account emits it. */
function transactionEvent(emitter: Address, txId: bigint, status: number): Log {
  const topics = encodeEventTopics({
    abi: bouncerAccountAbi,
    eventName: "TransactionEvent",
    args: { txId, functionHash: "0x00000000", requester: emitter },
  });
  const data = encodeAbiParameters(
    [{ type: "uint8" }, { type: "address" }, { type: "bytes32" }, { type: "bytes32" }],
    [status, emitter, zero32, zero32],
  );
  return { address: emitter, topics, data } as unknown as Log;
}

// Why this exists: reading the record back after mining went to an RPC node that had not seen the block yet, and an
// applied step was reported as failed. The receipt's own events are the outcome.
describe("finalStatus", () => {
  const account = randomAddress();

  it("takes the last status the account reported in the receipt", () => {
    const logs = [transactionEvent(account, 8n, PENDING), transactionEvent(account, 8n, familyConfig.completedStatus)];
    expect(finalStatus(logs, account)).toBe(familyConfig.completedStatus);
  });

  it("reports a step whose inner call failed as failed, though the transaction succeeded", () => {
    expect(finalStatus([transactionEvent(account, 2n, PENDING), transactionEvent(account, 2n, FAILED)], account)).toBe(FAILED);
  });

  it("ignores the same event from any other contract", () => {
    expect(finalStatus([transactionEvent(randomAddress(), 1n, familyConfig.completedStatus)], account)).toBeNull();
  });
});
