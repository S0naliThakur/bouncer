import { bytesToHex, getAddress, hexToBytes, type Address, type Hex } from "viem";

/** DNS wire-format encoding of an ENS name (ENSIP-10), as the Universal Resolver and ENSv2 resolver take it. */
export function dnsEncode(name: string): Hex {
  const parts: number[] = [];
  for (const label of name.split(".")) {
    const bytes = new TextEncoder().encode(label);
    if (bytes.length === 0 || bytes.length > 63) throw new Error(`invalid ENS label length in "${name}"`);
    parts.push(bytes.length, ...bytes);
  }
  parts.push(0);
  return bytesToHex(Uint8Array.from(parts));
}

/** One ERC-7930 v1 interoperable address. `address` is null for a chain identifier (a chain's native asset). */
export type InteropAddress = { chainType: number; chainId: bigint; address: Hex | null };

const EIP155_CHAIN_TYPE = 0x0000;

/** ERC-7930 v1 encoding of an EVM address on an EVM chain. */
export function encodeErc7930(chainId: bigint, address: Address): Hex {
  const ref = bigintToMinimalBytes(chainId);
  const addr = hexToBytes(address);
  return bytesToHex(Uint8Array.from([0x00, 0x01, 0x00, 0x00, ref.length, ...ref, addr.length, ...addr]));
}

/**
 * Parses an ENSIP-31 `payment-preference` record: ERC-7930 entries concatenated with no delimiter.
 * Returns null if any entry is malformed, because the spec says clients MUST ignore the whole record then.
 */
export function parsePaymentPreference(record: Hex): InteropAddress[] | null {
  const b = hexToBytes(record);
  const out: InteropAddress[] = [];
  let i = 0;
  while (i < b.length) {
    if (i + 6 > b.length) return null;
    const version = (b[i]! << 8) | b[i + 1]!;
    if (version !== 1) return null;
    const chainType = (b[i + 2]! << 8) | b[i + 3]!;
    const refLen = b[i + 4]!;
    i += 5;
    if (i + refLen + 1 > b.length) return null;
    const ref = b.slice(i, i + refLen);
    i += refLen;
    const addrLen = b[i]!;
    i += 1;
    if (refLen === 0 && addrLen === 0) return null;
    if (i + addrLen > b.length) return null;
    const addr = addrLen === 0 ? null : bytesToHex(b.slice(i, i + addrLen));
    i += addrLen;
    out.push({ chainType, chainId: bytesToBigint(ref), address: addr });
  }
  return out;
}

/** The first preferred ERC-20 on `chainId`, among tokens we can actually pay in; null if none applies. */
export function preferredToken(entries: InteropAddress[] | null, chainId: bigint, supported: Address[]): Address | null {
  if (!entries) return null;
  const allowed = new Set(supported.map((a) => a.toLowerCase()));
  for (const e of entries) {
    if (e.chainType !== EIP155_CHAIN_TYPE || e.chainId !== chainId || !e.address || e.address.length !== 42) continue;
    if (allowed.has(e.address.toLowerCase())) return getAddress(e.address);
  }
  return null;
}

function bigintToMinimalBytes(n: bigint): number[] {
  if (n < 0n) throw new Error("negative chain id");
  const out: number[] = [];
  while (n > 0n) {
    out.unshift(Number(n & 0xffn));
    n >>= 8n;
  }
  return out;
}

function bytesToBigint(b: Uint8Array): bigint {
  let n = 0n;
  for (const x of b) n = (n << 8n) | BigInt(x);
  return n;
}
