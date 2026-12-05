/** An error message the server chose to show (from our copy module), as opposed to a network or parse failure. */
export class ApiError extends Error {}

/** Throws an ApiError carrying the server's `error` text, or `fallback` when the response has none. */
export async function throwApiError(res: Response, fallback: string): Promise<never> {
  const body = (await res.json().catch(() => ({}))) as { error?: unknown };
  throw new ApiError(typeof body.error === "string" ? body.error : fallback);
}

/** The text to show for a caught error: the server's own message, otherwise our fallback copy. Never a raw error. */
export function displayError(e: unknown, fallback: string): string {
  return e instanceof ApiError ? e.message : fallback;
}
