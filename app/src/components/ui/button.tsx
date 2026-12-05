import type { ComponentPropsWithoutRef } from "react";
import { cx } from "./cx";

const variants = {
  /** The one primary action on a screen (DESIGN.md "Behaviour"). */
  primary: "bg-accent text-on-accent hover:bg-accent-hover",
  /** Every other action. */
  secondary: "border border-hairline-strong bg-surface text-ink hover:bg-raised",
  /** Inline, low-emphasis actions such as "Disconnect". */
  quiet: "text-ink-2 hover:text-ink",
} as const;

const sizes = {
  sm: "px-3 py-1.5",
  md: "px-3.5 py-2",
  /** The hero call to action. */
  lg: "min-h-11 px-5 text-body",
} as const;

type ButtonProps = ComponentPropsWithoutRef<"button"> & { variant?: keyof typeof variants; size?: keyof typeof sizes };

export function Button({ variant = "secondary", size = "md", className, type = "button", ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control text-label font-semibold transition-colors disabled:pointer-events-none disabled:opacity-40",
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    />
  );
}
