import { sepolia } from "viem/chains";

/**
 * Settings shared by the browser and the server. Client-safe: no secrets. Server-only knobs (rate limits, gas,
 * timeouts, pipeline timing) live in server/config.ts.
 */

/** Payment instruction length, enforced by the API and mirrored by the form. */
export const instructionChars = {
  min: 10,
  publicMax: 2_000,
  ownerMax: 4_000,
} as const;

/** Public tries may not spend more than this on a real guest. Strangers are refused on-chain anyway. */
export const PUBLIC_MAX_USD = "50";

/** How the UI polls a payment while the pipeline works on it. */
export const polling = {
  intervalMs: 2_000,
  errorIntervalMs: 4_000,
  /** After an owner approval, keep polling for at most this long (each poll advances the payment). */
  settleTimeoutMs: 3 * 60_000,
} as const;

export const EXPLORER = sepolia.blockExplorers.default.url;

/** New family members, enforced by the API and mirrored by the form. */
export const memberInput = {
  /** ENS labels people can pick: lowercase letters, digits and inner hyphens, up to 32 characters. */
  label: /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/,
  /** Whole US dollars for the automatic-payment limit. */
  autoLimitUsd: /^\d{1,6}$/,
  defaultAutoLimitUsd: "50",
} as const;
