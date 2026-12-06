import { copy } from "@/content/copy";
import { cx } from "../ui/cx";
import { outcomeOf, paidAutomatically, type PaymentView } from "@/lib/view";

const t = copy.verdict;

/** One plain sentence on why the payment ended where it did, plus the Uniswap conversion when there was one. */
export function WhyLine({ payment: p, className }: { payment: PaymentView; className?: string }) {
  const outcome = outcomeOf(p);
  if (outcome === "working") return null;
  const who = p.payee?.ensName ?? p.extracted?.payeeName ?? "";
  return (
    <div className={cx("space-y-2 text-body text-ink-2", className)}>
      <p>{paidAutomatically(p) ? t.whyPaidAutomatically : t.why[outcome]}</p>
      {outcome === "paid" && p.conversion && p.payout && p.amountUsd && (
        <p className="text-ink">{t.converted(p.amountUsd, p.payout.amount, p.payout.token, who)}</p>
      )}
    </div>
  );
}
