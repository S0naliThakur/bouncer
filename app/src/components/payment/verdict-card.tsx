import Link from "next/link";
import { copy } from "@/content/copy";
import { routes } from "@/lib/routes";
import { outcomeOf, type PaymentView } from "@/lib/view";
import { WhyLine } from "./why-line";
import { toneText } from "../ui/badge";
import { cx } from "../ui/cx";
import { Stamp } from "../ui/stamp";
import { Belief } from "./belief";
import { InvoiceText } from "./invoice-text";
import { outcomeTone } from "./status";
import { Trace } from "./trace";

const t = copy.verdict;

/**
 * One payment told in reading order: the invoice, what the AI believed, and what the chain did, with the verdict
 * stamped across the seam. Shown before anything is sent too, as an empty frame, so its layout explains the flow.
 */
export function VerdictCard({
  payment: p,
  instruction,
  mode = "public",
}: {
  payment: PaymentView | null;
  /** The text that was sent. Owner invoices are not in the public view, so the console passes what it sent. */
  instruction: string | null;
  mode?: "public" | "owner";
}) {
  const outcome = p ? outcomeOf(p) : null;
  const tone = outcome ? outcomeTone(outcome) : "neutral";
  return (
    <article className="overflow-hidden rounded-panel border border-hairline">
      <section className="space-y-2 border-b border-hairline bg-raised px-6 py-5 md:px-8">
        <h2 className="eyebrow">{t.step(1, t.invoice)}</h2>
        {instruction ? <InvoiceText text={instruction} clamped /> : <Idle>{mode === "owner" ? t.invoiceOwnerIdle : t.invoiceIdle}</Idle>}
      </section>

      <div className="relative grid md:grid-cols-2">
        <section className="theme-cream space-y-4 px-6 pt-20 pb-6 md:px-8 md:pb-8">
          <h2 className="eyebrow">{t.step(2, t.believed)}</h2>
          {p ? <Belief payment={p} /> : <Idle>{instruction ? copy.checkpoints.aiReading : t.believedIdle}</Idle>}
        </section>

        <section className="space-y-5 bg-surface px-6 pt-6 pb-6 md:px-8 md:pt-20 md:pb-8">
          <h2 className="eyebrow">{t.step(3, t.chainDid)}</h2>
          {p && outcome ? (
            <>
              <div className="space-y-2">
                <p className={cx("font-mono text-verdict font-bold uppercase", toneText[tone])}>{t.word[outcome]}</p>
                <WhyLine payment={p} className="max-w-md" />
              </div>
              <Trace payment={p} steps={["ens", "chain"]} />
              <Link href={routes.payment(p.id)} className="inline-flex font-mono text-label text-link hover:underline">
                {t.openReceipt}
              </Link>
            </>
          ) : (
            <Idle>{t.chainIdle}</Idle>
          )}
        </section>

        {outcome && outcome !== "working" && (
          <Stamp key={outcome} tone={tone} className="absolute top-6 left-1/2 -translate-x-1/2">
            {t.stamp[outcome]}
          </Stamp>
        )}
      </div>
    </article>
  );
}

function Idle({ children }: { children: React.ReactNode }) {
  return <p className="text-body text-ink-3">{children}</p>;
}
