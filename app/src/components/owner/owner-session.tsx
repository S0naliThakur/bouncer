"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createSiweMessage } from "viem/siwe";
import { useConnect, useConnection, useConnectors, useDisconnect, useSignMessage, useSwitchChain } from "wagmi";
import { sepolia } from "wagmi/chains";
import { copy } from "@/content/copy";
import { throwApiError } from "@/lib/api-error";
import { api } from "@/lib/routes";
import { short } from "@/lib/format";
import { Button } from "../ui/button";
import { Notice } from "../ui/notice";
import { Panel } from "../ui/panel";
import { walletError } from "./wallet-errors";

const t = copy.signIn;

/** The desk's sign-in: on success the page re-renders on the server, which now sees the owner session. */
export function DeskSignIn() {
  const router = useRouter();
  return <OwnerSignIn onSignedIn={() => router.refresh()} />;
}

/** Connect an injected wallet and sign in as a guardian (SIWE). Any wallet may sign in; it then acts only for its own account. */
function OwnerSignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const { address, chainId, isConnected } = useConnection();
  const connectors = useConnectors();
  const connect = useConnect();
  const disconnect = useDisconnect();
  const switchChain = useSwitchChain();
  const signMessage = useSignMessage();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signIn() {
    if (!address) return;
    setBusy(true);
    setError(null);
    try {
      if (chainId !== sepolia.id) await switchChain.mutateAsync({ chainId: sepolia.id });
      const { nonce } = (await (await fetch(api.authNonce, { cache: "no-store" })).json()) as { nonce: string };
      const message = createSiweMessage({
        address,
        chainId: sepolia.id,
        domain: window.location.host,
        nonce,
        uri: window.location.origin,
        version: "1",
        statement: t.statement,
      });
      const signature = await signMessage.mutateAsync({ message });
      const res = await fetch(api.authVerify, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, signature }),
      });
      if (!res.ok) await throwApiError(res, t.failed);
      onSignedIn();
    } catch (e) {
      setError(walletError(e, t.failed));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel padded className="space-y-4">
      <div className="space-y-1">
        <h2 className="font-medium">{t.title}</h2>
        <p className="text-label text-ink-2">{t.body}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!isConnected ? (
          connectors.length === 0 ? (
            <span className="text-label text-ink-3">{t.noWallet}</span>
          ) : (
            connectors.map((c) => (
              <Button
                key={c.uid}
                variant="primary"
                onClick={() => {
                  setError(null);
                  // wagmi always lists its injected connector; with no extension installed, connecting fails instead.
                  connect.mutate({ connector: c }, { onError: (e) => setError(String(e.name) === "ProviderNotFoundError" ? t.noWallet : e.message) });
                }}
              >
                {t.connect(c.name)}
              </Button>
            ))
          )
        ) : (
          <>
            <span className="rounded-control border border-hairline px-2.5 py-1.5 font-mono text-caption">{address && short(address)}</span>
            <Button variant="primary" disabled={busy} onClick={() => void signIn()}>
              {busy ? t.checkWallet : t.signIn}
            </Button>
            <Button variant="quiet" onClick={() => disconnect.mutate()}>
              {t.disconnect}
            </Button>
          </>
        )}
      </div>
      {error && <Notice tone="refuse">{error}</Notice>}
    </Panel>
  );
}
