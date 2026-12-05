import { copy } from "@/content/copy";
import { checkpoints, type Checkpoint, type PaymentView } from "@/lib/view";
import { Tooltip } from "../ui/tooltip";
import { CheckpointDot } from "./status";

/**
 * The checkpoint trace (DESIGN.md signature): AI read → ENS + guest list → chain, as a ruled checklist. Shows where a
 * payment stopped and why, in one plain sentence per checkpoint. `steps` limits it to some checkpoints, for places
 * that show the AI's reading separately. Rows are not numbered: the surrounding steps carry the reading order.
 */
export function Trace({ payment, steps }: { payment: PaymentView; steps?: Checkpoint["key"][] }) {
  const all = checkpoints(payment);
  const shown = steps ? all.filter((c) => steps.includes(c.key)) : all;
  return (
    <ol className="divide-y divide-hairline border-y border-hairline" aria-label={copy.checkpoints.listLabel}>
      {shown.map((c) => (
        <li key={c.key} className="flex gap-4 py-4">
          <CheckpointDot status={c.status} />
          <div className="min-w-0">
            <div className="eyebrow">{c.title}</div>
            <p className="mt-1 text-body wrap-anywhere text-ink">{c.headline}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Three small dots for table rows; hovering one shows what happened at that checkpoint. */
export function MiniTrace({ payment }: { payment: PaymentView }) {
  const cps = checkpoints(payment);
  return (
    <span role="group" aria-label={copy.checkpoints.listLabel} className="inline-flex items-center gap-1">
      {cps.map((c, i) => (
        <span key={c.key} className="inline-flex items-center gap-1">
          <Tooltip
            content={
              <>
                <span className="eyebrow block">{c.title}</span>
                <span className="mt-1 block wrap-anywhere">{c.headline}</span>
              </>
            }
          >
            <CheckpointDot status={c.status} size="sm" />
          </Tooltip>
          {i < cps.length - 1 && <span aria-hidden className="h-px w-2 bg-hairline-strong" />}
        </span>
      ))}
    </span>
  );
}

/** Column header naming the three dots of `MiniTrace`, in order. */
export function MiniTraceHeader() {
  const names = copy.checkpoints.shortTitles;
  return (
    <span className="whitespace-nowrap">
      {names.ai} <span aria-hidden>→</span> {names.ens} <span aria-hidden>→</span> {names.chain}
    </span>
  );
}
