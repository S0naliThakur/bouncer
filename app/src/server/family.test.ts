import { describe, expect, it } from "vitest";
import { stageOf, toFamily, viewingOf, type Family, type FamilyRow } from "./family";

const hash = `0x${"ab".repeat(32)}` as const;
const base: FamilyRow = {
  id: "00000000-0000-0000-0000-000000000001",
  guardian: "0x0f52A3CbeB2242A85bc6F4b2072b69Ea2CEEe8c2",
  recovery: "0x4B6F6A01ca12cd5c709450221f26782D56A8C179",
  account: "0x5b693c6c8df3f756dbbe80bfa90d3d07f8da1f3d",
  settlement: "0x386604b4771c595564943e6f2b9f48bdbbbc7b23",
  deployTxs: [],
  setupStep: 6,
  setupTxs: [],
  fundTx: hash,
  ipHash: null,
  createdAt: new Date(),
} as FamilyRow;

// Why: three lookups used to decide readiness separately, and the payment one skipped the check entirely.
describe("stageOf, the one readiness rule", () => {
  it("is none until the account is deployed, so the guardian can start again", () => {
    expect(stageOf(null)).toBe("none");
    expect(stageOf({ ...base, account: null, settlement: null })).toBe("none");
  });

  it("is configuring while the starting funds have not been sent, whatever the step counter says", () => {
    expect(stageOf({ ...base, fundTx: null })).toBe("configuring");
    expect(stageOf({ ...base, fundTx: null, setupStep: 6 })).toBe("configuring");
  });

  it("is ready once funded", () => {
    expect(stageOf(base)).toBe("ready");
  });
});

describe("toFamily", () => {
  it("gives no family for a row that is not ready", () => {
    expect(toFamily({ ...base, fundTx: null })).toBeNull();
    expect(toFamily(null)).toBeNull();
  });

  it("checksums every address of a ready row", () => {
    expect(toFamily(base)).toEqual({
      id: base.id,
      guardian: "0x0f52A3CbeB2242A85bc6F4b2072b69Ea2CEEe8c2",
      account: "0x5b693C6c8df3F756DbBE80BfA90D3D07f8da1F3d",
      settlement: "0x386604b4771C595564943E6f2b9F48BDbBbC7B23",
    });
  });
});

describe("viewingOf, whose account a page shows", () => {
  const own = toFamily(base)!;
  const demo: Family = { ...own, id: null };

  it("shows a visitor the demo family, with no right to add people", () => {
    expect(viewingOf(null, demo)).toEqual({ kind: "visitor", family: demo });
  });

  it("shows the demo family's owner the demo family as its guardian, still not self-serve", () => {
    expect(viewingOf(demo, demo).kind).toBe("demoGuardian");
  });

  it("shows any other guardian their own family", () => {
    expect(viewingOf(own, demo)).toEqual({ kind: "own", family: own });
  });
});
