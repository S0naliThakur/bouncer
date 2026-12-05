import { describe, expect, it } from "vitest";
import { dnsEncode, encodeErc7930, parsePaymentPreference, preferredToken } from "./ens-encoding";

describe("ERC-7930 / ENSIP-31", () => {
  it("encodes the ERC-7930 spec's mainnet example exactly", () => {
    expect(encodeErc7930(1n, "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045")).toBe(
      "0x00010000010114d8da6bf26964af9d7eed9e03e53415d37aa96045",
    );
  });

  it("parses the ENSIP-31 spec's three-entry example record", () => {
    const record =
      "0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb480001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda0291300010000010100";
    expect(parsePaymentPreference(record)).toEqual([
      { chainType: 0, chainId: 1n, address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48" },
      { chainType: 0, chainId: 8453n, address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" },
      { chainType: 0, chainId: 1n, address: null },
    ]);
  });

  it("round-trips the record bob holds on Sepolia (mEURC on chain 11155111)", () => {
    const eurc = "0x1d46dEff7c136626b006E4A35CA6f0cF7E11A698";
    const enc = encodeErc7930(11155111n, eurc);
    expect(enc).toBe("0x0001000003aa36a7141d46deff7c136626b006e4a35ca6f0cf7e11a698");
    expect(preferredToken(parsePaymentPreference(enc), 11155111n, [eurc])).toBe(eurc);
  });

  it("rejects the whole record when any entry is truncated", () => {
    expect(parsePaymentPreference("0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb4800010000")).toBeNull();
  });

  it("rejects an unknown version", () => {
    expect(parsePaymentPreference("0x00020000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb48")).toBeNull();
  });

  it("treats an empty record as no preference", () => {
    expect(parsePaymentPreference("0x")).toEqual([]);
    expect(preferredToken([], 11155111n, [])).toBeNull();
  });

  it("skips preferences on other chains or for tokens we cannot pay in", () => {
    const usdc = "0x80Ec369Cae8D7f26ef1A9b2A3903E179bE0EAaaf";
    const mainnetUsdc = encodeErc7930(1n, "0xA0b86991c6218b36c1d19d4a2E9Eb0cE3606eB48");
    const unsupported = encodeErc7930(11155111n, "0x1111111111111111111111111111111111111111");
    const ours = encodeErc7930(11155111n, usdc);
    const record = (mainnetUsdc + unsupported.slice(2) + ours.slice(2)) as `0x${string}`;
    expect(preferredToken(parsePaymentPreference(record), 11155111n, [usdc])).toBe(usdc);
  });
});

describe("dnsEncode", () => {
  it("matches the encoding the ENS CLI produced for getbouncer.eth", () => {
    expect(dnsEncode("getbouncer.eth")).toBe("0x0a676574626f756e6365720365746800");
  });

  it("refuses empty labels", () => {
    expect(() => dnsEncode("a..eth")).toThrow();
  });
});
