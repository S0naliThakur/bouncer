import type { ReactNode } from "react";
import { copy } from "@/content/copy";
import { outcomeOf, paidAutomatically, type PaymentView } from "@/lib/view";
import { PageHeader } from "../ui/page-header";
import { Belief } from "./belief";
import { InvoiceText } from "./invoice-text";
import { PaymentReceipt } from "./payment-receipt";
import { OutcomeBadge } from "./status";
import { Trace } from "./trace";
import { WhyLine } from "./why-line";

const t = copy.paymentDetail;
const v = copy.verdict;

/**
 * One payment, end to end, in the same order as the verdict card: the invoice, what the AI believed, what the chain
 * did and why; the receipt beside it.
 */
export function PaymentDetail({ payment: p }: { payment: PaymentView }) {
  const outcome = outcomeOf(p);
  return (
    <article className="grid items-start gap-12 lg:split-wide-start">
      <div className="space-y-10">
        <PageHeader
          eyebrow={
            <span className="flex flex-wrap items-center gap-3">
              <OutcomeBadge outcome={outcome} automatic={paidAutomatically(p)} />
              {t.source[p.source]}
              {p.lane && ` · ${t.lanePrefix} ${t.lane[p.lane]}`}
            </span>
          }
          title={paidAutomatically(p) ? t.titleAutomatic : t.title[outcome]}
        />
        <Step title={v.step(1, v.invoice)}>
          {p.instruction ? <InvoiceText text={p.instruction} /> : <p className="text-body text-ink-3">{v.invoiceHidden}</p>}
        </Step>
        <Step title={v.step(2, v.believed)}>
          <Belief payment={p} />
        </Step>
        <Step title={v.step(3, v.chainDid)}>
          <WhyLine payment={p} />
          <Trace payment={p} steps={["ens", "chain"]} />
        </Step>
      </div>
      <PaymentReceipt payment={p} />
    </article>
  );
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="eyebrow">{title}</h2>
      {children}
    </section>
  );
}
