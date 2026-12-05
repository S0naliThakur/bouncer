import { isAddress } from "viem";

/** Display formatting shared by every page. */

export function formatUsd(amount: string, fractionDigits = 2): string {
  return `${Number(amount).toFixed(fractionDigits)} USD`;
}

/** Times are shown in UTC so every viewer sees the same value. */
export const formatTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format;

/** A long hex value (address, hash) as its first and last characters. */
export function short(address: string): string {
  return address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address;
}

/** A payee as written: a raw address is shortened, a name is shown as is. */
export function displayTarget(payTo: string): string {
  const trimmed = payTo.trim();
  return isAddress(trimmed) ? short(trimmed) : payTo;
}

/** Stored error details are clauses ("payee is not …"); shown alone they read as a sentence. */
export function sentence(detail: string): string {
  const s = detail.trim();
  if (!s) return s;
  const capitalised = s[0]!.toUpperCase() + s.slice(1);
  return /[.!?]$/.test(capitalised) ? capitalised : `${capitalised}.`;
}
