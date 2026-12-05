import { describe, expect, it } from "vitest";
import { UserRejectedRequestError } from "viem";
import { walletError } from "@/components/owner/wallet-errors";
import { ApiError, displayError, throwApiError } from "./api-error";

describe("errors shown to people", () => {
  it("shows the server's own message, and nothing else, from an API failure", async () => {
    const withMessage = new Response(JSON.stringify({ error: "Only the treasury owner can sign in." }), { status: 403 });
    await expect(throwApiError(withMessage, "fallback")).rejects.toThrow("Only the treasury owner can sign in.");
    const notJson = new Response("<html>502 Bad Gateway</html>", { status: 502 });
    await expect(throwApiError(notJson, "fallback")).rejects.toThrow("fallback");
  });

  it("never shows a browser's raw network error", () => {
    expect(displayError(new TypeError("Failed to fetch"), "Something went wrong")).toBe("Something went wrong");
    expect(displayError(new ApiError("Too many tries this minute."), "x")).toBe("Too many tries this minute.");
  });

  it("shows a wallet's short message, not its multi-line details", () => {
    const rejected = new UserRejectedRequestError(new Error("MetaMask Tx Signature: User denied transaction signature."));
    expect(walletError(rejected, "Approval failed")).toBe(rejected.shortMessage);
    expect(walletError(rejected, "Approval failed")).not.toContain("\n");
    expect(walletError(new TypeError("Failed to fetch"), "Approval failed")).toBe("Approval failed");
  });
});
