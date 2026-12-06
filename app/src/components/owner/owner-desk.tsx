"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import type { Address } from "viem";
import { copy } from "@/content/copy";
import { formatUsd } from "@/lib/format";
import { polling } from "@/lib/settings";
import type { PaymentView } from "@/lib/view";
import { AddressLink } from "../payment/explorer-links";
import { MiniTrace } from "../payment/trace";
import { TryConsole } from "../payment/try-console";
import { Notice } from "../ui/notice";
import { Section } from "../ui/page-header";
import { Panel } from "../ui/panel";
import { ApproveButton } from "./approve-button";

const t = copy.desk;

/** The signed-in owner's view: held payments to approve, and the invoice form. Rendered only for the owner. */
export function OwnerDesk({ held, inFlight, account }: { held: PaymentView[]; inFlight: number; account: Address }) {
  const router = useRouter();

  // While payments are still moving, re-render the page: each render sweeps them forward and re-reads the held list.
  useEffect(() => {
    if (inFlight === 0) return;
    const timer = setTimeout(() => router.refresh(), polling.intervalMs);
    return () => clearTimeout(timer);
  }, [inFlight, held, router]);

  return (
    <div className="space-y-8">
      <Section title={t.heldTitle} aside={t.heldAside}>
        {inFlight > 0 && <Notice tone="hold">{t.inFlight(inFlight)}</Notice>}
        <Panel className="overflow-hidden">
          {held.length === 0 ? (
            <p className="px-4 py-8 text-center text-label text-ink-3">{t.heldEmpty}</p>
          ) : (
            <ul className="divide-y divide-hairline">
              {held.map((p) => (
                <HeldPayment key={p.id} payment={p}>
                  <ApproveButton paymentId={p.id} account={account} onSettled={() => router.refresh()} />
                </HeldPayment>
              ))}
            </ul>
          )}
        </Panel>
      </Section>

      <Section title={t.invoiceTitle}>
        <TryConsole mode="owner" />
      </Section>
    </div>
  );
}

function HeldPayment({ payment: p, children }: { payment: PaymentView; children: React.ReactNode }) {
  const amount = p.payout ? `${p.payout.amount} ${p.payout.token}` : p.amountUsd ? formatUsd(p.amountUsd) : "—";
  return (
    <li className="flex flex-wrap items-center gap-4 px-4 py-3">
      <MiniTrace payment={p} />
      <div className="min-w-0 flex-1">
        <div className="font-medium">{t.heldLine(amount, p.payee?.ensName ?? t.unnamedPayee)}</div>
        <div className="text-caption text-ink-2">
          {p.payee && <AddressLink address={p.payee.address} />} · {t.source[p.source]} · {p.policyReasons[0] ?? t.needsApproval}
        </div>
      </div>
      {children}
    </li>
  );
}
