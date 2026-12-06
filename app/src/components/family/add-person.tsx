"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { isAddress, type Address } from "viem";
import { useConnection, useSignTypedData, useSwitchChain } from "wagmi";
import { sepolia } from "wagmi/chains";
import { copy } from "@/content/copy";
import { throwApiError } from "@/lib/api-error";
import { api } from "@/lib/routes";
import { memberInput } from "@/lib/settings";
import type { FamilySettings } from "@/server/families";
import { walletError } from "../owner/wallet-errors";
import { Check as CheckStatus } from "../ui/badge";
import { Button } from "../ui/button";
import { Input, Label } from "../ui/field";
import { Check } from "../ui/icons";
import { Notice } from "../ui/notice";
import { Panel } from "../ui/panel";
import { stepTypedData, type PreparedStep } from "./sign-step";

const t = copy.family;

/*
 * Addresses this page has put on the allowlist. The server confirmed each from the transaction receipt, but the page
 * re-reads the allowlist from an RPC node that may not have the block yet, so the row would still offer "allow".
 */
const confirmedAllowed = new Set<string>();
const allowedListeners = new Set<() => void>();
function markAllowed(address: Address) {
  confirmedAllowed.add(address.toLowerCase());
  allowedListeners.forEach((l) => l());
}
function subscribeAllowed(l: () => void) {
  allowedListeners.add(l);
  return () => void allowedListeners.delete(l);
}
function useConfirmedAllowed(address: Address) {
  const key = address.toLowerCase();
  return useSyncExternalStore(subscribeAllowed, () => confirmedAllowed.has(key), () => false);
}

/** Signs and submits the allowlist step for `address`; shared by the add form and the guest list's "allow" button. */
function useAllow(account: Address) {
  const { chainId } = useConnection();
  const switchChain = useSwitchChain();
  const signTypedData = useSignTypedData();
  return async (address: Address, step?: PreparedStep) => {
    if (chainId !== sepolia.id) await switchChain.mutateAsync({ chainId: sepolia.id });
    if (!step) {
      const res = await fetch(`${api.familyAllow}?address=${address}`, { cache: "no-store" });
      if (!res.ok) await throwApiError(res, t.addFailed);
      step = ((await res.json()) as { step: PreparedStep }).step;
    }
    const signature = await signTypedData.mutateAsync(stepTypedData(step, account));
    const res = await fetch(api.familyAllow, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ address, metaTx: step.metaTx, signature }),
    });
    if (!res.ok) await throwApiError(res, t.addFailed);
    markAllowed(address);
  };
}

/** Gives a person their ENS name and records, then has the guardian's wallet put them on the allowlist. */
export function AddPerson({ account, settings }: { account: Address; settings: FamilySettings }) {
  const router = useRouter();
  const allow = useAllow(account);
  const [label, setLabel] = useState("");
  const [address, setAddress] = useState("");
  const [payoutToken, setPayoutToken] = useState<Address>(settings.payoutTokens[0]!.address);
  const [limit, setLimit] = useState<string>(memberInput.defaultAutoLimitUsd);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const valid = memberInput.label.test(label) && isAddress(address.trim()) && memberInput.autoLimitUsd.test(limit);

  async function add() {
    setError(null);
    setDone(null);
    try {
      setBusy(t.adding);
      const res = await fetch(api.familyMembers, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label, address: address.trim(), payoutToken, autoLimitUsd: limit }),
      });
      if (!res.ok) await throwApiError(res, t.addFailed);
      const body = (await res.json()) as { name: string; step: PreparedStep };
      router.refresh();
      setBusy(t.allowing);
      await allow(address.trim() as Address, body.step);
      setDone(t.added(body.name));
      setLabel("");
      setAddress("");
      router.refresh();
    } catch (e) {
      setError(walletError(e, t.addFailed));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Panel padded className="space-y-4">
      <div className="space-y-1">
        <h2 className="font-medium">{t.addTitle}</h2>
        <p className="text-label text-ink-2">{t.addBody(settings.guestParent)}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="label">{t.labelLabel}</Label>
          <div className="flex items-center gap-1.5">
            <Input id="label" placeholder="grandma" value={label} onChange={(e) => setLabel(e.target.value.toLowerCase())} />
            <span className="shrink-0 font-mono text-caption text-ink-3">.{settings.guestParent}</span>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="address">{t.addressLabel}</Label>
          <Input id="address" placeholder="0x…" value={address} onChange={(e) => setAddress(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="paidIn">{t.paidInLabel}</Label>
          <select
            id="paidIn"
            value={payoutToken}
            onChange={(e) => setPayoutToken(e.target.value as Address)}
            className="w-full rounded-control border border-hairline-strong bg-surface px-3 py-2 text-label focus:border-ink focus:outline-none"
          >
            {settings.payoutTokens.map((tk) => (
              <option key={tk.address} value={tk.address}>
                {t.paidInOption(tk.symbol, tk.converted)}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="limit">{t.limitLabel}</Label>
          <Input id="limit" inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, ""))} />
        </div>
      </div>
      <Button variant="primary" disabled={busy !== null || !valid} onClick={() => void add()}>
        {busy ?? t.add}
      </Button>
      {done && <Notice tone="pass">{done}</Notice>}
      {error && <Notice tone="refuse">{error}</Notice>}
    </Panel>
  );
}

/** For a person with a name but not yet on the allowlist (for example, the guardian closed the wallet prompt). */
export function AllowButton({ account, address }: { account: Address; address: Address }) {
  const router = useRouter();
  const allow = useAllow(account);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (useConfirmedAllowed(address))
    return (
      <CheckStatus ok icon={<Check />}>
        {copy.guests.allowed}
      </CheckStatus>
    );
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        size="sm"
        variant="primary"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setError(null);
          allow(address)
            .then(() => router.refresh())
            .catch((e: unknown) => setError(walletError(e, t.addFailed)))
            .finally(() => setBusy(false));
        }}
      >
        {busy ? t.allowing : t.allow}
      </Button>
      {error && <span className="text-caption text-refuse">{error}</span>}
    </span>
  );
}
