import Link from "next/link";
import { copy } from "@/content/copy";
import { displayTarget, formatTime } from "@/lib/format";
import { routes } from "@/lib/routes";
import { outcomeOf, paidAutomatically, type PaymentView } from "@/lib/view";
import { Panel } from "../ui/panel";
import { OutcomeBadge } from "./status";

const t = copy.home.recent;

/** A few real payments as cards, each opening its receipt. */
export function RecentPayments({ payments }: { payments: PaymentView[] }) {
  return (
    <ul className="grid gap-4 md:grid-cols-3">
      {payments.map((p) => {
        const who = p.payee?.ensName ?? displayTarget(p.extracted?.payTo ?? "");
        return (
          <li key={p.id}>
            <Link href={routes.payment(p.id)} className="group block h-full">
              <Panel padded className="flex h-full flex-col gap-3 transition-colors group-hover:border-hairline-strong">
                <span className="self-start">
                  <OutcomeBadge outcome={outcomeOf(p)} automatic={paidAutomatically(p)} />
                </span>
                <p className="text-body wrap-anywhere text-ink">{t.to(who, p.amountUsd ?? p.extracted?.amount ?? "?")}</p>
                {p.state === "SETTLED" && p.conversion && p.payout && (
                  <p className="text-label text-ink-2">{t.converted(p.payout.amount, p.payout.token)}</p>
                )}
                <p className="mt-auto flex justify-between gap-2 text-caption text-ink-3">
                  <span>{formatTime(new Date(p.createdAt))}</span>
                  <span className="font-mono text-link group-hover:underline">{t.open}</span>
                </p>
              </Panel>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
