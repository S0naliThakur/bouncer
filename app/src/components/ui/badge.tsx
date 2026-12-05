import type { ReactNode } from "react";
import { cx } from "./cx";

const toneClasses = {
  pass: "bg-pass-bg text-pass",
  hold: "bg-hold-bg text-hold",
  refuse: "bg-refuse-bg text-refuse",
  neutral: "border border-hairline bg-raised text-ink-2",
} as const;

export type Tone = keyof typeof toneClasses;

/** Text colour alone, for figures and verdict words that already sit next to an icon or a word. */
export const toneText: Record<Tone, string> = { pass: "text-pass", hold: "text-hold", refuse: "text-refuse", neutral: "text-ink-2" };

/** A status pill. Colour never stands alone: callers always pass an icon and a word (DESIGN.md "Colour"). */
export function Badge({ tone, icon, children }: { tone: Tone; icon: ReactNode; children: ReactNode }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption font-medium whitespace-nowrap", toneClasses[tone])}>
      {icon} {children}
    </span>
  );
}

/** Yes/no inline status with an icon, for table cells. */
export function Check({ ok, icon, children }: { ok: boolean; icon: ReactNode; children: ReactNode }) {
  return <span className={cx("inline-flex items-center gap-1", ok ? "text-pass" : "text-refuse")}>{icon} {children}</span>;
}
