import "server-only";
import { createPublicClient, createWalletClient, fallback, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { env } from "./env";
import { timeouts } from "./config";

function transport() {
  const e = env();
  return fallback([http(e.SEPOLIA_RPC_URL, { timeout: timeouts.rpcMs }), http(e.SEPOLIA_RPC_URL_FALLBACK, { timeout: timeouts.rpcMs })], {
    rank: false,
  });
}

let publicClientCache: ReturnType<typeof makePublic> | undefined;
function makePublic() {
  return createPublicClient({ chain: sepolia, transport: transport() });
}
export function publicClient() {
  return (publicClientCache ??= makePublic());
}

/** The three hot keys the hosted app holds. None of them can change the treasury's rules (see SECURITY.md). */
type Signer = "agent" | "broadcaster" | "policy";

export function signerAccount(who: Signer) {
  const e = env();
  const key = { agent: e.AGENT_PRIVATE_KEY, broadcaster: e.BROADCASTER_PRIVATE_KEY, policy: e.POLICY_PRIVATE_KEY }[who];
  return privateKeyToAccount(key as Hex);
}

export function walletClient(who: "agent" | "broadcaster") {
  return createWalletClient({ account: signerAccount(who), chain: sepolia, transport: transport() });
}
