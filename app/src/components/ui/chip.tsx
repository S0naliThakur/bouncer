import type { ComponentPropsWithoutRef } from "react";
import { cx } from "./cx";

/** A one-click choice in a row of options. The active chip is filled; touch target is 44px tall. */
export function Chip({
  active = false,
  className,
  type = "button",
  ...rest
}: ComponentPropsWithoutRef<"button"> & { active?: boolean }) {
  return (
    <button
      type={type}
      aria-pressed={active}
      className={cx(
        "inline-flex min-h-11 items-center rounded-full border px-4 text-label font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50",
        active ? "border-ink bg-ink text-canvas" : "border-hairline-strong text-ink hover:border-ink-3",
        className,
      )}
      {...rest}
    />
  );
}
