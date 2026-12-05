import type { ReactNode } from "react";
import type { Tone } from "./badge";
import { cx } from "./cx";

const tones: Record<Tone, string> = {
  pass: "border-pass text-pass",
  hold: "border-hold text-hold",
  refuse: "border-refuse text-refuse",
  neutral: "border-ink-3 text-ink-3",
};

const sizes = {
  /** Across a card, such as the verdict card's seam. */
  sm: "border-3 px-3 py-1 text-title",
  /** Across a receipt. */
  lg: "border-4 px-4 py-1 text-stamp",
} as const;

/**
 * The verdict, stamped on and tilted, landing with one short motion. Decorative: every place that shows a stamp
 * also states the outcome in text, so it is hidden from screen readers.
 */
export function Stamp({
  tone,
  size = "sm",
  inked = false,
  className,
  children,
}: {
  tone: Tone;
  size?: keyof typeof sizes;
  /** Printed onto paper: no backing, so the text underneath shows through the ink. */
  inked?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span aria-hidden className={cx("stamp animate-stamp pointer-events-none inline-block rounded-control", inked ? "mix-blend-multiply" : "bg-surface/90", tones[tone], sizes[size], className)}>
      {children}
    </span>
  );
}
