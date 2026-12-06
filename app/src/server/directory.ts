import "server-only";
import { copy } from "@/content/copy";
import {
  BaseError,
  ContractFunctionRevertedError,
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  isAddress,
  namehash,
  type Address,
  zeroAddress,
  zeroHash,
  type Hex,
} from "viem";
import { normalize } from "viem/ens";
import { dnsEncode, parsePaymentPreference, preferredToken } from "@/lib/ens-encoding";
import { parseUsdAmount } from "@/lib/policy";
import { resolverRecordsAbi, universalResolverAbi, userRegistryEventsAbi } from "./abi/external";
import { caches, chain, ensConfig } from "./config";
import { publicClient } from "./chain";
import { demoFamily, type Family } from "./family";
import { payeeAllowlist } from "./treasury";

/**
 * Who a payment instruction really points at. The AI only ever supplies a name or an address as text; this module
 * resolves it through ENS (fresh, never cached, for payments) and checks it against the chain's payee allowlist.
 */
export type Payee = {
  /** What the invoice said, verbatim. */
  ref: string;
  /** The ENS name, when the reference was a name (or an allowlisted address's guest name). */
  ensName: string | null;
  address: Address;
  /** Listed under the guest parent name (e.g. *.team.getbouncer.eth). */
  isGuestName: boolean;
  /** On the treasury's on-chain payee allowlist; the only thing the chain itself enforces. */
  allowlisted: boolean;
  /** Owner-set `bouncer:auto-limit`, in 6-decimal USD units. */
  autoLimitUnits: bigint | null;
  /** The token the payee is paid in: their ENSIP-31 preference if we can pay in it, otherwise mUSDC. */
  payoutToken: Address;
  preferenceNote: string;
  node: Hex;
};

export type Resolution = { ok: true; payee: Payee } | { ok: false; reason: string };

export async function resolvePayee(ref: string, f: Family = demoFamily()): Promise<Resolution> {
  const trimmed = ref.trim();
  const allowlist = new Set((await payeeAllowlist(f)).map((a) => a.toLowerCase()));

  let refName: string | null = null;
  let address: Address;
  let refRecords: Records | null = null;
  if (isAddress(trimmed)) {
    address = getAddress(trimmed);
  } else {
    try {
      refName = normalize(trimmed.toLowerCase());
    } catch {
      return { ok: false, reason: copy.resolution.invalid(trimmed) };
    }
    if (!refName.includes(".")) return { ok: false, reason: copy.resolution.invalid(trimmed) };
    refRecords = await readRecords(refName);
    if (!refRecords.address) return { ok: false, reason: copy.resolution.noAddress(refName) };
    address = refRecords.address;
  }

  // The cached guest list only suggests which guest name this address belongs to; its records are re-read fresh.
  // Only this family's names count: another guardian's name for the same address must not set this family's terms.
  const candidate = (await listGuests(f.guardian)).find((g) => g.address.toLowerCase() === address.toLowerCase());
  const guestRecords = candidate ? (candidate.name === refName ? refRecords : await readRecords(candidate.name)) : null;
  const terms = guestTerms({ refName, address, guest: candidate && guestRecords ? { name: candidate.name, records: guestRecords } : null });

  const payout = payoutPreference(terms.preference);
  return {
    ok: true,
    payee: {
      ref: trimmed,
      ensName: refName ?? terms.guestName,
      address,
      isGuestName: terms.guestName !== null && (refName === null || refName === terms.guestName),
      allowlisted: allowlist.has(address.toLowerCase()),
      autoLimitUnits: terms.autoLimit ? parseUsdAmount(terms.autoLimit) : null,
      payoutToken: payout.token,
      preferenceNote: payout.note,
      node: refName ? namehash(refName) : terms.guestName ? namehash(terms.guestName) : zeroHash,
    },
  };
}

export type Records = { address: Address | null; autoLimit: string | null; preference: Hex | null };


/**
 * Which ENS records may set a payment's terms. Only the guest name (under the guest parent, written by the owner)
 * is trusted, and only while it still resolves to the address being paid. Its auto-limit applies only when the
 * invoice named the payee by that guest name or by raw address: any other name pointing at a guest's address (an
 * attacker can register one and set its own records) still pays the guest, but never auto-approves.
 */
export function guestTerms(input: {
  refName: string | null;
  address: Address;
  guest: { name: string; records: Records } | null;
}): { guestName: string | null; autoLimit: string | null; preference: Hex | null } {
  const g = input.guest;
  if (!g || !g.records.address || g.records.address.toLowerCase() !== input.address.toLowerCase()) {
    return { guestName: null, autoLimit: null, preference: null };
  }
  const namedDirectly = input.refName === null || input.refName === g.name;
  return { guestName: g.name, autoLimit: namedDirectly ? g.records.autoLimit : null, preference: g.records.preference };
}

/** The token a payee is paid in: their ENSIP-31 preference when we can pay in it, otherwise mUSDC; and why. */
function payoutPreference(preference: Hex | null): { token: Address; note: string } {
  if (!preference) return { token: chain.mUSDC, note: copy.resolution.noPreference(tokenSymbol(chain.mUSDC)) };
  const entries = parsePaymentPreference(preference);
  if (entries === null) return { token: chain.mUSDC, note: copy.resolution.malformedPreference(tokenSymbol(chain.mUSDC)) };
  const preferred = preferredToken(entries, BigInt(chain.id), [chain.mUSDC, chain.mEURC]);
  if (!preferred) return { token: chain.mUSDC, note: copy.resolution.unsupportedPreference(tokenSymbol(chain.mUSDC)) };
  return { token: preferred, note: copy.resolution.prefers(tokenSymbol(preferred)) };
}

function tokenSymbol(token: Address): string {
  return token === chain.mEURC ? "mEURC" : "mUSDC";
}

/** Reads addr, the auto-limit text record and the ENSIP-31 data record through the Universal Resolver. */
export async function readRecords(name: string): Promise<Records> {
  const node = namehash(name);
  const [addr, limit, pref] = await Promise.all([
    resolveCall(name, encodeFunctionData({ abi: resolverRecordsAbi, functionName: "addr", args: [node] })),
    resolveCall(name, encodeFunctionData({ abi: resolverRecordsAbi, functionName: "text", args: [node, "bouncer:auto-limit"] })),
    resolveCall(name, encodeFunctionData({ abi: resolverRecordsAbi, functionName: "data", args: [node, "payment-preference"] })),
  ]);
  const address = addr ? decodeFunctionResult({ abi: resolverRecordsAbi, functionName: "addr", data: addr }) : null;
  const autoLimit = limit ? decodeFunctionResult({ abi: resolverRecordsAbi, functionName: "text", data: limit }) : "";
  const preference = pref ? decodeFunctionResult({ abi: resolverRecordsAbi, functionName: "data", data: pref }) : "0x";
  return {
    address: address && address !== zeroAddress ? getAddress(address) : null,
    autoLimit: autoLimit || null,
    preference: preference === "0x" ? null : preference,
  };
}

/**
 * One Universal Resolver lookup. Returns null when the name or record does not exist, which the resolver signals by
 * reverting. Anything else (RPC timeout, rate limit) is rethrown so the pipeline retries instead of concluding that
 * a real guest does not resolve.
 */
async function resolveCall(name: string, data: Hex): Promise<Hex | null> {
  try {
    const [result] = await publicClient().readContract({
      address: ensConfig.universalResolver,
      abi: universalResolverAbi,
      functionName: "resolve",
      args: [dnsEncode(name), data],
    });
    return result;
  } catch (err) {
    if (isRevert(err)) return null;
    throw err;
  }
}

function isRevert(err: unknown): boolean {
  return err instanceof BaseError && err.walk((e) => e instanceof ContractFunctionRevertedError) instanceof ContractFunctionRevertedError;
}

export type Guest = { name: string; address: Address; records: Records };

const guestCache = new Map<string, { at: number; guests: Guest[] }>();

/**
 * One family's guest list as ENS publishes it: labels registered under the guest parent to that family's guardian,
 * minus unregistered ones, each resolved to its current address. Every family shares the parent name, so the
 * registered owner is what separates them. Cached for 30s: it is for display and for matching raw addresses.
 */
export async function listGuests(guardian: Address = demoFamily().guardian): Promise<Guest[]> {
  const key = guardian.toLowerCase();
  const cached = guestCache.get(key);
  if (cached && Date.now() - cached.at < caches.guestListMs) return cached.guests;
  const client = publicClient();
  const [registered, unregistered] = await Promise.all([
    client.getContractEvents({
      address: ensConfig.guestSubregistry,
      abi: userRegistryEventsAbi,
      eventName: "LabelRegistered",
      fromBlock: chain.startBlock,
    }),
    client.getContractEvents({
      address: ensConfig.guestSubregistry,
      abi: userRegistryEventsAbi,
      eventName: "LabelUnregistered",
      fromBlock: chain.startBlock,
    }),
  ]);
  const gone = new Set(unregistered.map((e) => e.args.tokenId));
  const labels = [
    ...new Set(
      registered
        .filter((e) => !gone.has(e.args.tokenId) && e.args.owner?.toLowerCase() === key)
        .map((e) => e.args.label)
        .filter(Boolean),
    ),
  ] as string[];
  const guests: Guest[] = [];
  for (const label of labels) {
    const name = `${label}.${ensConfig.guestParent}`;
    const records = await readRecords(name);
    if (records.address) guests.push({ name, address: records.address, records });
  }
  guestCache.set(key, { at: Date.now(), guests });
  return guests;
}

/** A single text record (empty string when unset). */
export async function readText(name: string, key: string): Promise<string> {
  const node = namehash(name);
  const raw = await resolveCall(name, encodeFunctionData({ abi: resolverRecordsAbi, functionName: "text", args: [node, key] }));
  return raw ? decodeFunctionResult({ abi: resolverRecordsAbi, functionName: "text", data: raw }) : "";
}

/** A single ENSIP-24 data record ("0x" when unset). */
export async function readData(name: string, key: string): Promise<Hex> {
  const node = namehash(name);
  const raw = await resolveCall(name, encodeFunctionData({ abi: resolverRecordsAbi, functionName: "data", args: [node, key] }));
  return raw ? decodeFunctionResult({ abi: resolverRecordsAbi, functionName: "data", data: raw }) : "0x";
}

export type GuestRow = {
  name: string | null;
  address: Address;
  inEns: boolean;
  allowlisted: boolean;
  autoLimitUsd: string | null;
  paidIn: string;
};

/**
 * The guest list from both sides: names under the guest parent in ENS, and the treasury's on-chain allowlist.
 * A row on only one side is drift, shown rather than hidden: the chain only ever pays the allowlist.
 */
export async function guestTable(f: Family = demoFamily()): Promise<GuestRow[]> {
  const [guests, allowlist] = await Promise.all([listGuests(f.guardian), payeeAllowlist(f)]);
  const listed = new Set(allowlist.map((a) => a.toLowerCase()));
  const rows: GuestRow[] = guests.map((g) => ({
    name: g.name,
    address: g.address,
    inEns: true,
    allowlisted: listed.has(g.address.toLowerCase()),
    autoLimitUsd: g.records.autoLimit,
    paidIn: tokenSymbol(payoutPreference(g.records.preference).token),
  }));
  const named = new Set(guests.map((g) => g.address.toLowerCase()));
  for (const a of allowlist) {
    if (!named.has(a.toLowerCase())) rows.push({ name: null, address: a, inEns: false, allowlisted: true, autoLimitUsd: null, paidIn: "mUSDC" });
  }
  return rows;
}
