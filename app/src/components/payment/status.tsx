import { copy } from "@/content/copy";
import type { CheckpointStatus, Outcome } from "@/lib/view";
import { Badge, type Tone } from "../ui/badge";
import { cx } from "../ui/cx";
import { Check, Cross, Dash, Pause, Spinner } from "../ui/icons";

const outcomeStyle: Record<Outcome, { tone: Tone; Icon: typeof Check }> = {
  paid: { tone: "pass", Icon: Check },
  held: { tone: "hold", Icon: Pause },
  refused: { tone: "refuse", Icon: Cross },
  stopped: { tone: "neutral", Icon: Dash },
  working: { tone: "neutral", Icon: Spinner },
};

/** The tone each outcome is shown in: badges, stamps and verdict words all use this. */
export function outcomeTone(outcome: Outcome): Tone {
  return outcomeStyle[outcome].tone;
}

/** `automatic` marks a paid payment that no human approved (see `paidAutomatically`). */
export function OutcomeBadge({ outcome, automatic = false }: { outcome: Outcome; automatic?: boolean }) {
  const s = outcomeStyle[outcome];
  return (
    <Badge tone={s.tone} icon={<s.Icon />}>
      {automatic && outcome === "paid" ? copy.outcome.paidAutomatically : copy.outcome[outcome]}
    </Badge>
  );
}

const dotStyle: Record<CheckpointStatus, { className: string; Icon: typeof Check }> = {
  passed: { className: "border-pass bg-pass text-on-accent", Icon: Check },
  held: { className: "border-hold bg-hold text-on-accent", Icon: Pause },
  refused: { className: "border-refuse bg-refuse text-on-accent", Icon: Cross },
  pending: { className: "border-hairline-strong bg-surface text-ink-3", Icon: Spinner },
  skipped: { className: "border-hairline bg-raised text-ink-3", Icon: Dash },
};

export function CheckpointDot({ status, size = "md" }: { status: CheckpointStatus; size?: "sm" | "md" }) {
  const s = dotStyle[status];
  return (
    <span
      role="img"
      aria-label={copy.checkpointStatus[status]}
      className={cx("grid shrink-0 place-items-center rounded-full border transition-colors duration-150", size === "sm" ? "size-5" : "size-7", s.className)}
    >
      <s.Icon />
    </span>
  );
}
