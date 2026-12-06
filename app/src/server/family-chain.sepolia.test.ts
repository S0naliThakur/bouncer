import { describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { hashTypedData, type Address } from "viem";
import { approvalTypedData } from "@/lib/approval-typed-data";
import { chain } from "./config";
import { resolvePayee } from "./directory";
import { demoFamily } from "./family";
import {
  addPayeeStep,
  deployFamilyContracts,
  deployMemberResolver,
  fundFamily,
  registerMemberName,
  setupStep,
  submitStep,
  unsignedStep,
} from "./family-chain";

const live = Boolean(process.env.SEPOLIA_RPC_URL && process.env.AGENT_PRIVATE_KEY);
const spend = process.env.RUN_FAMILY_E2E === "1";

describe.skipIf(!live)("self-serve family steps against Sepolia (read-only)", { timeout: 60_000 }, () => {
  it("the typed data a wallet signs for a setup step hashes to exactly what the account verifies", async () => {
    const owner = process.env.OWNER_ADDRESS as Address;
    const step = await addPayeeStep(chain.account, "0x000000000000000000000000000000000000dEaD");
    const mt = await unsignedStep(chain.account, step, owner);
    expect(hashTypedData(approvalTypedData(mt, chain.id, chain.account))).toBe(mt.message);
  });
});

// Spends Sepolia gas from the broadcaster and leaves a real throwaway family on-chain. Opt in with RUN_FAMILY_E2E=1.
describe.skipIf(!live || !spend)("self-serve family end to end on Sepolia", { timeout: 900_000 }, () => {
  it("a guardian key signs every step; the family can then pay only the person the guardian added", async () => {
    const guardian = privateKeyToAccount(generatePrivateKey());
    const recovery = privateKeyToAccount(generatePrivateKey()).address;
    const signAndSubmit = async (account: Address, step: Awaited<ReturnType<typeof setupStep>>) => {
      const mt = await unsignedStep(account, step, guardian.address);
      // What MetaMask does for eth_signTypedData_v4.
      const signature = await guardian.signTypedData(approvalTypedData(mt, chain.id, account));
      return submitStep(account, step.kind, { ...mt, signature });
    };

    const f = await deployFamilyContracts(guardian.address, recovery);
    console.log("family", f.account, f.settlement);
    for (let i = 0; i < 6; i++) {
      const r = await signAndSubmit(f.account, await setupStep(i, f));
      console.log("step", i, r.hash, r.completed);
      expect(r.completed).toBe(true);
    }
    console.log("funded", await fundFamily(f.account));

    const label = `e2e-${Date.now().toString(36)}`;
    const member = privateKeyToAccount(generatePrivateKey()).address;
    const name = `${label}.team.getbouncer.eth`;
    const { resolver, hash } = await deployMemberResolver(guardian.address, { name, address: member, payoutToken: chain.mEURC, autoLimitUsd: "75" });
    console.log("resolver", resolver, hash);
    console.log("name", await registerMemberName(label, guardian.address, resolver));
    const added = await signAndSubmit(f.account, await addPayeeStep(f.account, member));
    expect(added.completed).toBe(true);

    const family = { id: "e2e", account: f.account, settlement: f.settlement, guardian: guardian.address };
    const r = await resolvePayee(name, family);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payee.address).toBe(member);
    expect(r.payee.allowlisted).toBe(true);
    expect(r.payee.payoutToken).toBe(chain.mEURC);
    expect(r.payee.autoLimitUnits).toBe(75_000_000n);
    // The demo family neither lists this person nor would take terms from their name.
    const demo = await resolvePayee(name, demoFamily());
    expect(demo.ok && demo.payee.allowlisted).toBe(false);
    expect(demo.ok && demo.payee.autoLimitUnits).toBe(null);
  });
});
