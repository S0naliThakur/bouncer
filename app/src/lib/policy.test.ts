import { describe, expect, it } from "vitest";
import { copy } from "@/content/copy";
import { classify, parseUsdAmount, type PolicyInput } from "./policy";

const usd = (n: number) => BigInt(Math.round(n * 1e6));

const base: PolicyInput = {
  source: "owner",
  isGuest: true,
  currency: "USD",
  amountUnits: usd(100),
  autoLimitUnits: usd(250),
  autoApprovedTodayUnits: 0n,
  dailyAutoCapUnits: usd(1000),
  flags: [],
};

describe("classify", () => {
  it("is green only when every condition holds", () => {
    expect(classify(base).lane).toBe("green");
  });

  it("allows an amount exactly at the limit and refuses one unit above it", () => {
    expect(classify({ ...base, amountUnits: usd(250) }).lane).toBe("green");
    expect(classify({ ...base, amountUnits: usd(250) + 1n }).lane).toBe("amber");
  });

  it("never auto-pays public input, even for a guest within limits", () => {
    const d = classify({ ...base, source: "public" });
    expect(d.lane).toBe("amber");
    expect(d.reasons).toContain(copy.policyReasons.publicSource);
  });

  it("treats a missing auto-limit as zero", () => {
    expect(classify({ ...base, autoLimitUnits: null }).lane).toBe("amber");
  });

  it("stops auto-approving once the daily cap would be exceeded", () => {
    expect(classify({ ...base, autoApprovedTodayUnits: usd(900) }).lane).toBe("green");
    expect(classify({ ...base, autoApprovedTodayUnits: usd(900) + 1n }).lane).toBe("amber");
  });

  it("sends any extractor warning to a human", () => {
    expect(classify({ ...base, flags: ["payout_details_changed"] }).lane).toBe("amber");
  });

  it("does not auto-pay non-USD invoices or non-guests", () => {
    expect(classify({ ...base, currency: "EUR" }).lane).toBe("amber");
    expect(classify({ ...base, isGuest: false }).lane).toBe("amber");
  });
});

describe("parseUsdAmount", () => {
  it("parses plain and comma-grouped amounts into 6-decimal units", () => {
    expect(parseUsdAmount("100")).toBe(100_000_000n);
    expect(parseUsdAmount("1,250.50")).toBe(1_250_500_000n);
  });

  it("rejects zero, negatives, too many decimals and junk", () => {
    for (const bad of ["0", "-5", "1.1234567", "12abc", "", "1e6"]) expect(parseUsdAmount(bad)).toBeNull();
  });
});
