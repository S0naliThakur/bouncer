import { describe, expect, it } from "vitest";
import { hashTypedData, keccak256, toHex } from "viem";
import { approvalTypedData } from "@/lib/approval-typed-data";
import { checkRequest, payeeAllowlist, readApprovalOutcome, readRequestOutcome, requestCall, unsignedApproval } from "./treasury";
import { demoFamily } from "./family";

// Read-only checks against transactions recorded on Sepolia during setup.
// Skipped unless the environment is loaded (run via scripts/with-env.sh).
const live = Boolean(process.env.SEPOLIA_RPC_URL && process.env.AGENT_PRIVATE_KEY);

// Network-bound: a replay may fall back from a historical block to the latest one, so allow 30s per test.
describe.skipIf(!live)("treasury against Sepolia", { timeout: 30_000 }, () => {
  it("reads the allowed request as Bloxchain txId 7", async () => {
    const out = await readRequestOutcome("0x0fef8b2b4b177853fd536e944eebd1848a97e0b9abae947025d0cfc130ab01ef", demoFamily());
    expect(out).toEqual({ kind: "requested", txId: 7n });
  });

  it("decodes the decoy request's on-chain refusal as TargetNotWhitelisted", async () => {
    const out = await readRequestOutcome("0x36f2a5625eae66ebb5deb79abbcf5b88ca27b8f480bdbdcb61b98e6fb54a2db9", demoFamily());
    expect(out.kind).toBe("refused");
    if (out.kind !== "refused") return;
    expect(out.reason.name).toBe("TargetNotWhitelisted");
    expect(String(out.reason.args[0]).toLowerCase()).toBe("0x74961f1123599d386a030d791bc3832be42bab22");
  });

  it("reads the policy-signed approval as settled", async () => {
    const out = await readApprovalOutcome("0xcb4f03ced1ddc917523a7d90824d54a4b4fe65ebc6ecb21adae0a4a77f4eb126", 7n, demoFamily());
    expect(out).toEqual({ kind: "settled" });
  });

  it("reads the on-chain payee allowlist (alice and bob)", async () => {
    const list = (await payeeAllowlist(demoFamily())).map((a) => a.toLowerCase());
    expect(list).toEqual([
      "0xd72619bf4808a9ea6ebad4b2635f2906f53fe63e",
      "0xf99f830501b84d022b4d85e3cc2205e2f99afb38",
    ]);
  });
});

describe.skipIf(!live)("request pre-checks against Sepolia (no transaction sent)", { timeout: 30_000 }, () => {
  const USDC = "0x80Ec369Cae8D7f26ef1A9b2A3903E179bE0EAaaf" as const;
  const base = { tokenIn: USDC, tokenOut: USDC, amountOut: 1_000_000n, maxIn: 1_000_000n, payeeNode: `0x${"0".repeat(64)}` as const };

  it("predicts the allowlist refusal for the decoy and gives it a small gas limit", async () => {
    const r = await checkRequest(
      requestCall({ ...base, invoiceId: keccak256(toHex(`check-decoy-${Date.now()}`)), payee: "0x74961f1123599D386A030D791Bc3832be42baB22" }, demoFamily()),
    );
    expect(r.predictedRefusal?.name).toBe("TargetNotWhitelisted");
    expect(r.gas).toBe(300_000n);
  });

  it("estimates an accepted request above the 1.5M that previously ran out of gas", async () => {
    const r = await checkRequest(
      requestCall({ ...base, invoiceId: keccak256(toHex(`check-alice-${Date.now()}`)), payee: "0xD72619Bf4808A9Ea6EBaD4B2635F2906F53FE63e" }, demoFamily()),
    );
    expect(r.predictedRefusal).toBeNull();
    expect(r.gas).toBeGreaterThan(1_500_000n);
  });
});

describe.skipIf(!live)("owner approval typed data (signs nothing, sends nothing)", { timeout: 30_000 }, () => {
  it("hashes to exactly the message the account will verify for the waiting payment (txId 8)", async () => {
    const owner = process.env.OWNER_ADDRESS as `0x${string}`;
    const mt = await unsignedApproval(8n, owner, demoFamily());
    const typed = approvalTypedData(mt, 11155111, "0xB309d1126144A29De4e61ac3E1D250073bC3deB3");
    expect(hashTypedData(typed)).toBe(mt.message);
    expect(mt.params.signer.toLowerCase()).toBe(owner.toLowerCase());
  });
});
