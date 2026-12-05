import { ApiError } from "@/lib/api-error";

/**
 * What to show for an error in a wallet flow: the server's own message, a wallet's short message ("User rejected the
 * request."), or our fallback copy. Never a raw stack or a multi-line technical dump (DESIGN.md). viem and wagmi each
 * have their own BaseError class, both with `shortMessage`, so this checks the shape rather than the class.
 */
export function walletError(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error && "shortMessage" in e && typeof e.shortMessage === "string" && e.shortMessage) return e.shortMessage;
  return fallback;
}
