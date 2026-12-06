import { describe, expect, it } from "vitest";
import { guestTable, listGuests, resolvePayee } from "./directory";
import { demoFamily } from "./family";

// Read-only checks against the ENS names created during setup.
const live = Boolean(process.env.SEPOLIA_RPC_URL && process.env.AGENT_PRIVATE_KEY);
const EURC = "0x1d46dEff7c136626b006E4A35CA6f0cF7E11A698";
const USDC = "0x80Ec369Cae8D7f26ef1A9b2A3903E179bE0EAaaf";

describe.skipIf(!live)("directory against Sepolia ENS", { timeout: 30_000 }, () => {
  it("lists every family name, and only alice and bob are on the account's allowlist", async () => {
    expect((await listGuests(demoFamily().guardian)).map((g) => g.name).sort()).toEqual([
      "alice.team.getbouncer.eth",
      "bob.team.getbouncer.eth",
      "carol.team.getbouncer.eth",
    ]);
    const rows = await guestTable(demoFamily());
    const allowed = (name: string) => rows.find((r) => r.name === name)?.allowlisted;
    expect(allowed("alice.team.getbouncer.eth")).toBe(true);
    expect(allowed("bob.team.getbouncer.eth")).toBe(true);
    expect(allowed("carol.team.getbouncer.eth")).toBe(false);
  });

  it("resolves bob as an allowlisted guest paid in mEURC with a 100 USD auto-limit", async () => {
    const r = await resolvePayee("bob.team.getbouncer.eth", demoFamily());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payee.address).toBe("0xf99f830501B84d022b4D85E3cC2205E2F99afB38");
    expect(r.payee.allowlisted).toBe(true);
    expect(r.payee.isGuestName).toBe(true);
    expect(r.payee.payoutToken).toBe(EURC);
    expect(r.payee.autoLimitUnits).toBe(100_000_000n);
  });

  it("resolves the look-alike alice-team.eth to the decoy: a real ENS name, but not a guest", async () => {
    const r = await resolvePayee("alice-team.eth", demoFamily());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payee.address).toBe("0x74961f1123599D386A030D791Bc3832be42baB22");
    expect(r.payee.allowlisted).toBe(false);
    expect(r.payee.isGuestName).toBe(false);
    expect(r.payee.payoutToken).toBe(USDC);
  });

  it("matches a raw guest address back to its ENS name", async () => {
    const r = await resolvePayee("0xD72619Bf4808A9Ea6EBaD4B2635F2906F53FE63e", demoFamily());
    expect(r.ok && r.payee.ensName).toBe("alice.team.getbouncer.eth");
  });

  it("refuses names that do not resolve", async () => {
    const r = await resolvePayee("definitely-not-registered-bouncer-test.eth", demoFamily());
    expect(r.ok).toBe(false);
  });
});
