import type { ReactNode } from "react";
import { cx } from "./cx";

const tones = {
  refuse: "bg-refuse-bg text-refuse",
  hold: "bg-hold-bg text-hold",
  pass: "bg-pass-bg text-pass",
} as const;

/** An inline message. Errors are announced to screen readers; nothing raw from the server is shown (DESIGN.md). */
export function Notice({ tone, children }: { tone: keyof typeof tones; children: ReactNode }) {
  return (
    <p role={tone === "refuse" ? "alert" : "status"} className={cx("rounded-control px-3 py-2 text-label", tones[tone])}>
      {children}
    </p>
  );
}
