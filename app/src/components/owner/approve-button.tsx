"use client";

import { useState } from "react";
import type { Address } from "viem";
import { useConnection, useSignTypedData, useSwitchChain } from "wagmi";
import { sepolia } from "wagmi/chains";
import { copy } from "@/content/copy";
import { approvalTypedData, reviveMetaTx } from "@/lib/approval-typed-data";
import { isMoving } from "@/lib/payment-states";
import { ApiError, throwApiError } from "@/lib/api-error";
import { api } from "@/lib/routes";
import { polling } from "@/lib/settings";
import { Button } from "../ui/button";
import { walletError } from "./wallet-errors";

const t = copy.approve;
type Phase = "idle" | "busy" | "settling" | "done";
const label: Record<Phase, string> = { idle: t.idle, busy: t.busy, settling: t.settling, done: t.done };

/** Polls the payment (each poll advances it one step) until it stops moving, or the settle timeout passes. */
async function pollUntilResting(id: string) {
  const deadline = Date.now() + polling.settleTimeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(api.payment(id), { cache: "no-store" });
    if (res.ok && !isMoving(((await res.json()) as { state: string }).state)) return;
    await new Promise((r) => setTimeout(r, polling.intervalMs));
  }
}

/**
 * Approves a held payment with the owner's wallet. The wallet displays the typed data it signs (recipient, token,
 * amount); the server checks the signer and the account verifies it again on-chain before paying.
 */
export function ApproveButton({ paymentId, account, onSettled }: { paymentId: string; account: Address; onSettled: () => void }) {
  const { chainId, isConnected } = useConnection();
  const switchChain = useSwitchChain();
  const signTypedData = useSignTypedData();
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);

  async function approve() {
    setPhase("busy");
    setError(null);
    try {
      if (chainId !== sepolia.id) await switchChain.mutateAsync({ chainId: sepolia.id });
      const res = await fetch(api.approval(paymentId), { cache: "no-store" });
      if (!res.ok) await throwApiError(res, t.loadFailed);
      const body = (await res.json()) as { metaTx?: unknown };
      if (!body.metaTx) throw new ApiError(t.loadFailed);
      const signature = await signTypedData.mutateAsync(approvalTypedData(reviveMetaTx(body.metaTx), sepolia.id, account));
      const post = await fetch(api.approval(paymentId), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ metaTx: body.metaTx, signature }),
      });
      if (!post.ok) await throwApiError(post, t.rejected);
      // The approval is on its way; polling the payment is what moves it to settled (nothing else may be polling).
      setPhase("settling");
      await pollUntilResting(paymentId);
      setPhase("done");
      onSettled();
    } catch (e) {
      setPhase("idle");
      setError(walletError(e, t.failed));
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="primary" size="sm" disabled={!isConnected || phase !== "idle"} onClick={() => void approve()}>
        {label[phase]}
      </Button>
      {error && (
        <span role="alert" className="max-w-64 text-right text-caption text-refuse">
          {error}
        </span>
      )}
    </div>
  );
}
