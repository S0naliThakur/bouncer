import { describe, expect, it } from "vitest";
import { sentence } from "./format";
import { checkpoints, outcomeOf, paidAutomatically, type PaymentView } from "./view";

const base: PaymentView = {
  id: "x",
  familyId: null,
  source: "public",
  state: "RECEIVED",
  lane: null,
  createdAt: "2026-12-05T00:00:00Z",
  instruction: null,
  extracted: null,
  payee: null,
  amountUsd: null,
  payout: null,
  policyReasons: [],
  requestTx: null,
  approveTx: null,
  bloxTxId: null,
  refusal: null,
  conversion: null,
  error: { code: null, detail: null },
};
const extracted = {
  payTo: "alice-team.eth",
  payToKind: "ens_name",
  payeeName: "Alice",
  amount: "120",
  currency: "USD",
  invoiceRef: "INV-2292",
  rationale: "",
  flags: [],
};
const decoy = {
  ensName: "alice-team.eth",
  address: "0x74961f1123599D386A030D791Bc3832be42baB22",
  isGuestName: false,
  allowlisted: false,
  autoLimitUsd: null,
  preferenceNote: "",
};

describe("checkpoints", () => {
  it("shows a chain refusal as: AI passed, ENS not a guest, chain refused with the decoded reason", () => {
    const [ai, ens, chain] = checkpoints({
      ...base,
      state: "REJECTED_ONCHAIN",
      extracted,
      payee: decoy,
      refusal: { name: "TargetNotWhitelisted", summary: "The treasury refused: not on its payee allowlist." },
    });
    expect([ai!.status, ens!.status, chain!.status]).toEqual(["passed", "refused", "refused"]);
    expect(ens!.headline).toContain("not on the guest list");
    expect(chain!.headline).toBe("The treasury refused: not on its payee allowlist.");
  });

  it("says a team name is not enough when its address is missing from the treasury allowlist", () => {
    const named = { ...decoy, ensName: "carol.team.getbouncer.eth", isGuestName: true, allowlisted: false };
    const [, ens] = checkpoints({ ...base, state: "REJECTED_ONCHAIN", extracted, payee: named });
    expect(ens!.status).toBe("refused");
    expect(ens!.headline).toBe("carol.team.getbouncer.eth has a name on the guest list, but its address is not on the account's allowlist");
  });

  it("never shows a step as in progress once the payment has stopped", () => {
    const cps = checkpoints({ ...base, state: "NEEDS_ATTENTION", extracted, error: { code: "AMOUNT_UNCLEAR", detail: "could not read the amount" } });
    expect(cps.map((c) => c.status)).not.toContain("pending");
    expect(cps[1]!.status).toBe("skipped");
  });

  it("marks a held payment as held at the chain checkpoint", () => {
    const cps = checkpoints({ ...base, state: "AWAITING_OWNER", extracted, payee: { ...decoy, allowlisted: true } });
    expect(cps.map((c) => c.status)).toEqual(["passed", "passed", "held"]);
  });

  it("stops at ENS when the payee does not resolve", () => {
    const cps = checkpoints({ ...base, state: "UNRESOLVABLE_PAYEE", extracted, error: { code: "x", detail: "nope.eth does not resolve" } });
    expect(cps.map((c) => c.status)).toEqual(["passed", "refused", "skipped"]);
  });
});

describe("paidAutomatically", () => {
  it("is true only for a settled payment the policy approved, never for one the guardian approved", () => {
    expect(paidAutomatically({ state: "SETTLED", lane: "green" })).toBe(true);
    expect(paidAutomatically({ state: "SETTLED", lane: "amber" })).toBe(false);
    expect(paidAutomatically({ state: "APPROVAL_SENT", lane: "green" })).toBe(false);
  });
});

describe("outcomeOf", () => {
  it("maps states to the four outcomes the UI shows", () => {
    expect(outcomeOf({ state: "SETTLED" })).toBe("paid");
    expect(outcomeOf({ state: "AWAITING_OWNER" })).toBe("held");
    expect(outcomeOf({ state: "REJECTED_ONCHAIN" })).toBe("refused");
    expect(outcomeOf({ state: "UNRESOLVABLE_PAYEE" })).toBe("stopped");
    expect(outcomeOf({ state: "REQUEST_SENT" })).toBe("working");
  });

  it("shows a stored error clause as a sentence", () => {
    expect(sentence("the invoice is in EUR; only USD invoices can be paid")).toBe("The invoice is in EUR; only USD invoices can be paid.");
    expect(sentence("Already a sentence.")).toBe("Already a sentence.");
  });
});
