import { copy } from "@/content/copy";
import { checkpoints, type PaymentView } from "@/lib/view";

/** What the AI took the instruction to mean, as a quote: its own rationale when it gave one. Model output, untrusted. */
export function Belief({ payment: p }: { payment: PaymentView }) {
  const e = p.extracted;
  const text = e?.rationale || checkpoints(p)[0]!.headline;
  const flags = e?.flags.map((f) => copy.paymentDetail.flags[f] ?? f).join(", ");
  return (
    <div className="space-y-3">
      <p className="font-serif text-quote wrap-anywhere italic">
        <span className="sr-only">{copy.paymentDetail.rationaleSr}</span>“{text}”
      </p>
      {flags && <p className="text-label text-ink-2">{copy.verdict.flagged(flags)}</p>}
    </div>
  );
}
