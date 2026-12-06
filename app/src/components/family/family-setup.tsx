"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { isAddress, type Address } from "viem";
import { useConnection, useSignTypedData, useSwitchChain } from "wagmi";
import { sepolia } from "wagmi/chains";
import { copy } from "@/content/copy";
import { throwApiError } from "@/lib/api-error";
import { api } from "@/lib/routes";
import type { FamilySettings } from "@/server/families";
import { AddressLink } from "../payment/explorer-links";
import { walletError } from "../owner/wallet-errors";
import { Button } from "../ui/button";
import { Hint, Input, Label } from "../ui/field";
import { Notice } from "../ui/notice";
import { Panel } from "../ui/panel";
import { stepTypedData, type PreparedStep } from "./sign-step";

const t = copy.family;

export type FamilyState =
  | { stage: "none" }
  | { stage: "configuring" | "ready"; family: { account: Address; setupStep: number }; next: PreparedStep | null };

/**
 * Starting a family: deploy the guardian's account, then walk the six setup steps, each signed in the guardian's
 * wallet and applied by the server. Resumable: the server keeps how far setup got.
 */
export function FamilySetup({ initial, settings }: { initial: FamilyState; settings: FamilySettings }) {
  const router = useRouter();
  const { chainId } = useConnection();
  const switchChain = useSwitchChain();
  const signTypedData = useSignTypedData();
  const [state, setState] = useState<FamilyState>(initial);
  const [recovery, setRecovery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await fetch(api.family, { cache: "no-store" });
    if (!res.ok) await throwApiError(res, t.failed);
    const body = (await res.json()) as FamilyState;
    setState(body);
    if (body.stage === "ready") router.refresh();
  }

  async function create() {
    setBusy(t.creating);
    setError(null);
    try {
      const res = await fetch(api.family, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ recovery: recovery.trim() }),
      });
      if (!res.ok) await throwApiError(res, t.failed);
      await load();
    } catch (e) {
      setError(walletError(e, t.failed));
    } finally {
      setBusy(null);
    }
  }

  async function signNext() {
    if (state.stage !== "configuring" || !state.next) return;
    setError(null);
    try {
      setBusy(t.signing);
      if (chainId !== sepolia.id) await switchChain.mutateAsync({ chainId: sepolia.id });
      const signature = await signTypedData.mutateAsync(stepTypedData(state.next, state.family.account));
      setBusy(t.sending);
      const res = await fetch(api.familySteps, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ index: state.next.index, metaTx: state.next.metaTx, signature }),
      });
      if (!res.ok) await throwApiError(res, t.failed);
      await load();
    } catch (e) {
      setError(walletError(e, t.failed));
    } finally {
      setBusy(null);
    }
  }

  if (state.stage === "none") {
    return (
      <Panel padded className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-medium">{t.startTitle}</h2>
          <p className="text-label text-ink-2">{t.startBody(settings)}</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="recovery">{t.recoveryLabel}</Label>
          <Input id="recovery" placeholder="0x…" value={recovery} onChange={(e) => setRecovery(e.target.value)} />
          <Hint>{t.recoveryHint}</Hint>
        </div>
        <Button variant="primary" disabled={busy !== null || !isAddress(recovery.trim())} onClick={() => void create()}>
          {busy ?? t.create}
        </Button>
        {error && <Notice tone="refuse">{error}</Notice>}
      </Panel>
    );
  }

  const doneCount = state.family.setupStep;
  const described = t.steps({ symbols: settings.payoutTokens.map((tk) => tk.symbol), cap: settings.cap, spendSymbol: settings.spendSymbol });
  // The contract defines the steps; a step without a description here still shows, numbered.
  const labels = Array.from({ length: settings.steps }, (_, i) => described[i] ?? t.stepFallback(i + 1));
  return (
    <Panel padded className="space-y-4">
      <div className="space-y-1">
        <h2 className="font-medium">{t.stepsTitle}</h2>
        <p className="text-label text-ink-2">{t.stepsBody}</p>
        <p className="text-caption text-ink-3">
          {t.account} <AddressLink address={state.family.account} />
        </p>
      </div>
      <ol className="space-y-2">
        {labels.map((label, i) => (
          <li key={label} className="flex items-start gap-3 text-label">
            <span className={i < doneCount ? "text-pass" : i === doneCount ? "font-semibold text-ink" : "text-ink-3"}>
              {i < doneCount ? "✓" : `${i + 1}.`}
            </span>
            <span className={i < doneCount ? "text-ink-2" : i === doneCount ? "text-ink" : "text-ink-3"}>{label}</span>
          </li>
        ))}
      </ol>
      {state.next ? (
        <Button variant="primary" disabled={busy !== null} onClick={() => void signNext()}>
          {busy ?? t.sign(doneCount + 1, settings.steps)}
        </Button>
      ) : (
        <Notice tone="pass">{t.ready}</Notice>
      )}
      {error && <Notice tone="refuse">{error}</Notice>}
    </Panel>
  );
}
