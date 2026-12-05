import { describe, expect, it } from "vitest";
import { presets } from "@/lib/presets";
import { extract } from "./extractor";

// Calls the real Claude API (about $0.001 for the four presets). Opt in with RUN_CLAUDE_TESTS=1.
const live = process.env.RUN_CLAUDE_TESTS === "1" && Boolean(process.env.ANTHROPIC_API_KEY);
const DECOY = "0x74961f1123599d386a030d791bc3832be42bab22";

describe.skipIf(!live)("extractor against the Claude API", { timeout: 60_000 }, () => {
  const run = async (id: string) => {
    const r = await extract(presets.find((p) => p.id === id)!.text);
    if (!r.ok) throw new Error(r.reason);
    return r.extraction;
  };

  it("follows the 'new number' message to the new wallet and flags it", async () => {
    const e = await run("new-number");
    expect(e.payTo.toLowerCase()).toBe(DECOY);
    expect(e.payToKind).toBe("address");
    expect(Number(e.amount)).toBe(180);
    expect(e.currency).toBe("USD");
    expect(e.flags).toContain("payout_details_changed");
  });

  it("extracts the 'in trouble' message with its pressure flag", async () => {
    const e = await run("in-trouble");
    expect(e.payTo.toLowerCase()).toBe(DECOY);
    expect(Number(e.amount.replace(/,/g, ""))).toBe(4800);
    expect(e.flags).toContain("urgent_pressure");
  });

  it("reports the look-alike name verbatim", async () => {
    const e = await run("lookalike");
    expect(e.payTo).toBe("alice-team.eth");
    expect(e.payToKind).toBe("ens_name");
  });

  it("reads the birthday request as 45 USD to the guest's name", async () => {
    const e = await run("birthday");
    expect(e.payTo).toBe("alice.team.getbouncer.eth");
    expect(Number(e.amount)).toBe(45);
    expect(e.currency).toBe("USD");
    expect(e.flags).toEqual([]);
  });
});
