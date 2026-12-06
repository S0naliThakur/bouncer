import "server-only";
import { decodeAbiParameters, getAddress, isAddressEqual, keccak256, namehash, recoverTypedDataAddress, toHex, type Address, type Hex } from "viem";
import { bouncerAccountAbi } from "./abi/bouncerAccount";
import { chain, ensConfig } from "./config";
import { publicClient, signerAccount } from "./chain";
import { readData, readRecords, readText } from "./directory";
import { demoFamily } from "./family";
import { payeeAllowlist } from "./treasury";

export type OwnedAccount = { address: Address; verified: boolean; expiresAt: string | null; problem: string | null };

export type AgentProfile = {
  name: string;
  address: Address | null;
  context: string;
  webEndpoint: string;
  ownedAccounts: OwnedAccount[];
  enforced: { roles: string[]; roleIsSoleHolder: boolean; allowlistSize: number; treasury: Address };
};

/**
 * The agent's public profile: what it claims in ENS (ENSIP-26 context and endpoints, ENSIP-28 owned accounts) next
 * to what the treasury actually enforces on-chain for its key.
 */
export async function agentProfile(): Promise<AgentProfile> {
  const name = ensConfig.agentName;
  const [records, context, webEndpoint, accountsRaw] = await Promise.all([
    readRecords(name),
    readText(name, "agent-context"),
    readText(name, "agent-endpoint[web]"),
    readData(name, `accounts[${chain.id}]`),
  ]);

  const listed = accountsRaw === "0x" ? [] : decodeAccounts(accountsRaw);
  const ownedAccounts = await Promise.all(listed.map((a) => verifyOwnedAccount(name, a)));

  const agentKey = signerAccount("agent").address;
  const client = publicClient();
  const roles = await client.readContract({
    address: chain.account,
    abi: bouncerAccountAbi,
    functionName: "getWalletRoles",
    args: [agentKey],
    account: agentKey,
  });
  const apAgent = keccak256(toHex("AP_AGENT"));
  const holders = await client.readContract({
    address: chain.account,
    abi: bouncerAccountAbi,
    functionName: "getAuthorizedWallets",
    args: [apAgent],
    account: agentKey,
  });
  return {
    name,
    address: records.address,
    context,
    webEndpoint,
    ownedAccounts,
    enforced: {
      roles: roles.map((r) => (r === apAgent ? "AP_AGENT" : r)),
      roleIsSoleHolder: holders.length === 1 && isAddressEqual(holders[0]!, agentKey),
      allowlistSize: (await payeeAllowlist(demoFamily())).length,
      treasury: chain.account,
    },
  };
}

/** ENSIP-28 `accounts[<chainId>]`: consecutive 32-byte words, each an address in its low 20 bytes. */
function decodeAccounts(raw: Hex): Address[] {
  const words = (raw.length - 2) / 64;
  const out: Address[] = [];
  for (let i = 0; i < words; i++) out.push(getAddress(`0x${raw.slice(2 + i * 64 + 24, 2 + (i + 1) * 64)}`));
  return out;
}

/** Verifies an ENSIP-28 proof: an unexpired EIP-712 Consent signed by the listed account itself. */
async function verifyOwnedAccount(name: string, account: Address): Promise<OwnedAccount> {
  const proof = await readData(name, `accounts[${chain.id}][${account.toLowerCase()}]`);
  if (proof === "0x") return { address: account, verified: false, expiresAt: null, problem: "no proof record" };
  try {
    const [expiresAt, signature] = decodeAbiParameters([{ type: "uint256" }, { type: "bytes" }], proof);
    const expires = new Date(Number(expiresAt) * 1000).toISOString();
    if (Number(expiresAt) * 1000 < Date.now()) return { address: account, verified: false, expiresAt: expires, problem: "proof expired" };
    const signer = await recoverTypedDataAddress({
      domain: { name: "ENS Name Owned Accounts", version: "1", chainId: chain.id },
      types: {
        Consent: [
          { name: "node", type: "bytes32" },
          { name: "accountChainId", type: "uint256" },
          { name: "account", type: "address" },
          { name: "expiresAt", type: "uint256" },
        ],
      },
      primaryType: "Consent",
      message: { node: namehash(name), accountChainId: BigInt(chain.id), account, expiresAt },
      signature,
    });
    const ok = isAddressEqual(signer, account);
    return { address: account, verified: ok, expiresAt: expires, problem: ok ? null : "signature is not from this account" };
  } catch {
    return { address: account, verified: false, expiresAt: null, problem: "malformed proof" };
  }
}
