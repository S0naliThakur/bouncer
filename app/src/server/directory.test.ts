import { beforeEach, describe, expect, it, vi } from "vitest";
import { ContractFunctionExecutionError, ContractFunctionRevertedError, HttpRequestError } from "viem";
import { universalResolverAbi } from "./abi/external";

const readContract = vi.fn();
vi.mock("./chain", () => ({ publicClient: () => ({ readContract }) }));
vi.mock("./treasury", () => ({ payeeAllowlist: async () => [] }));
const guardian = "0x00000000000000000000000000000000000000A1";
vi.mock("./family", () => ({ demoFamily: () => ({ id: null, account: guardian, settlement: guardian, guardian }) }));

const { resolvePayee, guestTerms } = await import("./directory");
const { demoFamily } = await import("./family");

function revert() {
  return new ContractFunctionExecutionError(
    new ContractFunctionRevertedError({ abi: universalResolverAbi, functionName: "resolve", message: "execution reverted" }),
    { abi: universalResolverAbi, functionName: "resolve", args: [], contractAddress: "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe" },
  );
}

describe("resolvePayee error handling", () => {
  beforeEach(() => {
    readContract.mockReset();
  });

  it("treats a resolver revert as a name that does not resolve", async () => {
    readContract.mockRejectedValue(revert());
    const r = await resolvePayee("nobody.eth", demoFamily());
    expect(r).toEqual({ ok: false, reason: "nobody.eth does not resolve to an address" });
  });

  it("rethrows RPC failures so the pipeline retries instead of refusing a real guest", async () => {
    readContract.mockRejectedValue(new HttpRequestError({ url: "https://rpc.example", status: 429 }));
    await expect(resolvePayee("alice.team.getbouncer.eth", demoFamily())).rejects.toThrow(HttpRequestError);
  });
});

describe("guestTerms: which ENS records may set a payment's terms", () => {
  const alice = "0xD72619Bf4808A9Ea6EBaD4B2635F2906F53FE63e" as const;
  const guest = { name: "alice.team.getbouncer.eth", records: { address: alice, autoLimit: "250", preference: "0x01" as const } };

  it("applies the guest's own limit when the invoice names the guest", () => {
    expect(guestTerms({ refName: "alice.team.getbouncer.eth", address: alice, guest })).toEqual({
      guestName: "alice.team.getbouncer.eth",
      autoLimit: "250",
      preference: "0x01",
    });
  });

  it("applies the guest's limit when the invoice gives the raw address", () => {
    expect(guestTerms({ refName: null, address: alice, guest }).autoLimit).toBe("250");
  });

  it("never auto-approves through another name that points at a guest's address", () => {
    // An attacker registers alice-pay.eth → Alice's address with its own high auto-limit. Pays Alice, but needs the owner.
    const t = guestTerms({ refName: "alice-pay.eth", address: alice, guest });
    expect(t.autoLimit).toBeNull();
    expect(t.guestName).toBe("alice.team.getbouncer.eth");
  });

  it("ignores a cached guest entry whose name now resolves elsewhere", () => {
    const moved = { ...guest, records: { ...guest.records, address: "0x0000000000000000000000000000000000000001" as const } };
    expect(guestTerms({ refName: null, address: alice, guest: moved })).toEqual({ guestName: null, autoLimit: null, preference: null });
  });
});
